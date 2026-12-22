import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Entity } from '@/types/schema';

export const entityAutoHighlightKey = new PluginKey('entityAutoHighlight');

export interface EntityAutoHighlightOptions {
  getEntities: () => Entity[];
  isEnabled: () => boolean;
}

interface MatchTerm {
  term: string;
  entityId: string;
  kind: Entity['kind'];
}

interface CompiledMatcher {
  entitiesRef: Entity[];
  regex: RegExp | null;
  termLookup: Map<string, MatchTerm>;
}

let cachedMatcher: CompiledMatcher | null = null;

function getCompiledMatcher(entities: Entity[]): CompiledMatcher {
  if (cachedMatcher && cachedMatcher.entitiesRef === entities) {
    return cachedMatcher;
  }

  const terms: MatchTerm[] = [];
  for (const ent of entities) {
    const trimmed = ent.name.trim();
    if (trimmed.length >= 2) {
      terms.push({ term: trimmed, entityId: ent.id, kind: ent.kind });
    }
    for (const alias of ent.aliases) {
      const trimmedAlias = alias.trim();
      if (trimmedAlias.length >= 2) {
        terms.push({
          term: trimmedAlias,
          entityId: ent.id,
          kind: ent.kind,
        });
      }
    }
  }

  if (terms.length === 0) {
    cachedMatcher = {
      entitiesRef: entities,
      regex: null,
      termLookup: new Map(),
    };
    return cachedMatcher;
  }

  // 最长词优先匹配，避免短词截断长词
  terms.sort((a, b) => b.term.length - a.term.length);
  const termLookup = new Map<string, MatchTerm>();
  const escapedParts: string[] = [];
  for (const item of terms) {
    const key = item.term.toLowerCase();
    if (!termLookup.has(key)) {
      termLookup.set(key, item);
      escapedParts.push(item.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    }
  }

  cachedMatcher = {
    entitiesRef: entities,
    regex:
      escapedParts.length > 0
        ? new RegExp(escapedParts.join('|'), 'gi')
        : null,
    termLookup,
  };
  return cachedMatcher;
}

function buildDecorations(
  doc: Parameters<typeof DecorationSet.create>[0],
  entities: Entity[],
  enabled: boolean,
  previous = DecorationSet.empty,
  start = 0,
  end = doc.content.size,
): DecorationSet {
  if (!enabled || entities.length === 0) {
    return DecorationSet.empty;
  }

  const { regex, termLookup } = getCompiledMatcher(entities);
  if (!regex) {
    return DecorationSet.empty;
  }

  const decorations: Decoration[] = [];

  doc.nodesBetween(start, end, (node, pos) => {
    if (!node.isText || !node.text) return;
    // 若该文本节点已带有伏笔高亮标记，则不叠加实体自动标注
    if (node.marks.some((m) => m.type.name === 'foreshadow')) {
      return;
    }

    regex.lastIndex = 0;
    let match: RegExpExecArray | null = regex.exec(node.text);
    while (match !== null) {
      const matchedText = match[0];
      const info = termLookup.get(matchedText.toLowerCase());
      if (info) {
        const from = pos + match.index;
        const to = from + matchedText.length;
        decorations.push(
          Decoration.inline(from, to, {
            class: `ink-auto-entity ink-auto-entity--${info.kind}`,
            'data-entity-id': info.entityId,
            'data-entity-kind': info.kind,
            ...(matchedText.length <= 6 ? { 'data-short-term': 'true' } : {}),
          }),
        );
      }
      match = regex.exec(node.text);
    }
  });

  if (previous === DecorationSet.empty) return DecorationSet.create(doc, decorations);
  return previous.remove(previous.find(start, end)).add(doc, decorations);
}

export const EntityAutoHighlight = Extension.create<EntityAutoHighlightOptions>({
  name: 'entityAutoHighlight',

  addOptions() {
    return {
      getEntities: () => [],
      isEnabled: () => true,
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin({
        key: entityAutoHighlightKey,
        state: {
          init: (_config, state) =>
            buildDecorations(
              state.doc,
              options.getEntities(),
              options.isEnabled(),
            ),
          apply: (tr, oldSet: DecorationSet, oldState, { doc }) => {
            const refresh = tr.getMeta(entityAutoHighlightKey);
            if (!refresh && !tr.docChanged) return oldSet;
            const entities = options.getEntities();
            if (!options.isEnabled() || !entities.length) return DecorationSet.empty;
            if (refresh) return buildDecorations(doc, entities, true);

            // 比较节点也能捕获没有位置映射的伏笔标记变更。扩至整段以覆盖跨编辑点的词。
            const before = oldState.doc.content;
            const start = before.findDiffStart(doc.content);
            const end = before.findDiffEnd(doc.content);
            if (start === null || !end) return oldSet;
            const left = doc.resolve(start);
            const right = doc.resolve(Math.max(start, end.b));
            if (!left.depth || !right.depth) return buildDecorations(doc, entities, true);
            return buildDecorations(
              doc, entities, true, oldSet.map(tr.mapping, doc),
              left.start(1), right.end(1),
            );
          },
        },
        props: {
          decorations(state) {
            return entityAutoHighlightKey.getState(state) as DecorationSet;
          },
        },
      }),
    ];
  },
});
