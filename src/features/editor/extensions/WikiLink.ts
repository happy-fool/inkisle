import { Node, mergeAttributes } from '@tiptap/core';
import type { EntityKind } from '@/types/schema';

export type WikiLinkTargetType = 'entity' | 'chapter' | 'foreshadow';

export interface WikiLinkAttrs {
  targetType: WikiLinkTargetType;
  targetId: string;
  label: string;
  entityKind?: EntityKind | '';
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wikiLink: {
      insertWikiLink: (attrs: WikiLinkAttrs) => ReturnType;
    };
  }
}

export const WikiLink = Node.create({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      targetType: {
        default: 'entity',
        parseHTML: (el) => {
          const val = el.getAttribute('data-wikilink-type');
          return val === 'chapter' || val === 'foreshadow' ? val : 'entity';
        },
        renderHTML: (attrs) => ({
          'data-wikilink-type': String(attrs.targetType ?? 'entity'),
        }),
      },
      targetId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-wikilink-id') ?? '',
        renderHTML: (attrs) => ({
          'data-wikilink-id': String(attrs.targetId ?? ''),
        }),
      },
      entityKind: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-wikilink-kind') ?? '',
        renderHTML: (attrs) => ({
          'data-wikilink-kind': String(attrs.entityKind ?? ''),
        }),
      },
      label: {
        default: '',
        parseHTML: (el) =>
          el.getAttribute('data-wikilink-label') ?? el.textContent ?? '',
        renderHTML: (attrs) => ({
          'data-wikilink-label': String(attrs.label ?? ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-wikilink-id]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const targetType = String(node.attrs.targetType ?? 'entity');
    const entityKind = String(node.attrs.entityKind ?? '');
    const label = String(node.attrs.label ?? '');
    const variant =
      targetType === 'chapter'
        ? 'chapter'
        : targetType === 'foreshadow'
          ? 'foreshadow'
          : entityKind === 'location' || entityKind === 'lore'
            ? entityKind
            : 'character';

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: `ink-wikilink ink-wikilink--${variant}`,
        title: `Ctrl + 左键跳转：${label}`,
        contenteditable: 'false',
      }),
      label,
    ];
  },

  renderText({ node }) {
    return `[[${String(node.attrs.label ?? '')}]]`;
  },

  addCommands() {
    return {
      insertWikiLink:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              targetType: attrs.targetType,
              targetId: attrs.targetId,
              label: attrs.label,
              entityKind: attrs.entityKind ?? '',
            },
          });
        },
    };
  },
});
