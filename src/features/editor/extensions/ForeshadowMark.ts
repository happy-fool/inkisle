import { Mark, mergeAttributes } from '@tiptap/core';
import type { ForeshadowStatus } from '@/types/schema';

export interface ForeshadowMarkAttrs {
  foreshadowId: string;
  status: ForeshadowStatus;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    foreshadow: {
      setForeshadowMark: (attrs: ForeshadowMarkAttrs) => ReturnType;
      unsetForeshadowMark: () => ReturnType;
    };
  }
}

export const ForeshadowMark = Mark.create({
  name: 'foreshadow',
  inclusive: false,
  excludes: 'foreshadow',

  addAttributes() {
    return {
      foreshadowId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-foreshadow-id'),
        renderHTML: (attributes) => {
          if (!attributes.foreshadowId) return {};
          return { 'data-foreshadow-id': String(attributes.foreshadowId) };
        },
      },
      status: {
        default: 'planted',
        parseHTML: (element) =>
          element.getAttribute('data-foreshadow-status') || 'planted',
        renderHTML: (attributes) => {
          const status =
            attributes.status === 'hinted' || attributes.status === 'resolved'
              ? attributes.status
              : 'planted';
          return { 'data-foreshadow-status': status };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-foreshadow-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const statusAttr = HTMLAttributes['data-foreshadow-status'];
    const status =
      statusAttr === 'hinted' || statusAttr === 'resolved'
        ? statusAttr
        : 'planted';

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        class: `ink-fs-mark ink-fs-mark--${status}`,
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setForeshadowMark:
        (attrs) =>
        ({ commands }) => {
          return commands.setMark(this.name, attrs);
        },
      unsetForeshadowMark:
        () =>
        ({ commands }) => {
          return commands.unsetMark(this.name);
        },
    };
  },
});
