import { Node, mergeAttributes } from '@tiptap/core';
import type { EntityKind } from '@/types/schema';

export interface EntityMentionAttrs {
  entityId: string;
  entityKind: EntityKind;
  label: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    entityMention: {
      insertEntityMention: (attrs: EntityMentionAttrs) => ReturnType;
    };
  }
}

export const EntityMention = Node.create({
  name: 'entityMention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      entityId: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-entity-id') ?? '',
        renderHTML: (attributes) => ({
          'data-entity-id': String(attributes.entityId ?? ''),
        }),
      },
      entityKind: {
        default: 'character',
        parseHTML: (element) => {
          const val = element.getAttribute('data-entity-kind');
          return val === 'location' || val === 'lore' ? val : 'character';
        },
        renderHTML: (attributes) => {
          const kind =
            attributes.entityKind === 'location' ||
            attributes.entityKind === 'lore'
              ? attributes.entityKind
              : 'character';
          return { 'data-entity-kind': kind };
        },
      },
      label: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-entity-label') ?? element.textContent ?? '',
        renderHTML: (attributes) => ({
          'data-entity-label': String(attributes.label ?? ''),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-entity-id]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const kind =
      node.attrs.entityKind === 'location' || node.attrs.entityKind === 'lore'
        ? (node.attrs.entityKind as EntityKind)
        : 'character';
    const label = String(node.attrs.label ?? '');

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: `ink-entity-pill ink-entity-pill--${kind}`,
        ...(label.length <= 6 ? { 'data-short-term': 'true' } : {}),
        contenteditable: 'false',
      }),
      label,
    ];
  },

  renderText({ node }) {
    return String(node.attrs.label ?? '');
  },

  addCommands() {
    return {
      insertEntityMention:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },
});
