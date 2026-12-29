import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor, JSONContent } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { Link2 } from 'lucide-react';
import {
  WikiLink,
  type WikiLinkTargetType,
} from '@/features/editor/extensions/WikiLink';
import {
  WikiLinkPopup,
  type WikiLinkPopupState,
} from '@/features/editor/WikiLinkPopup';
import {
  buildWikiLinkCandidates,
  resolveWikiLinkTerm,
  type WikiLinkCandidate,
} from '@/lib/wikiLinks';
import type { Chapter, Entity, Foreshadowing } from '@/types/schema';

interface CodexRichTextEditorProps {
  entityKey: string;
  value: string;
  onChange: (nextValue: string) => void;
  entities: Entity[];
  chapters: Chapter[];
  foreshadowings: Foreshadowing[];
  onJumpLink: (
    targetType: WikiLinkTargetType,
    targetId: string,
    label: string,
  ) => void;
  placeholder?: string;
}

const WIKI_OPEN_TRIGGER_RE = /(?:\[\[|【【|\[【|【\[)([^\[\]【】\n]{0,24})$/;
const WIKI_CLOSED_TOKEN_RE =
  /(?:\[\[|【【|\[【|【\[)([^\[\]【】\n]{1,36})(?:\]\]|】】|】\]|\]】)$/;
const WIKI_TOKEN_GLOBAL_RE =
  /(?:\[\[|【【|\[【|【\[)([^\[\]【】\n]{1,48})(?:\]\]|】】|】\]|\]】)/g;

function markdownToTipTapDoc(
  raw: string,
  entities: Entity[],
  chapters: Chapter[],
  foreshadowings: Foreshadowing[],
): JSONContent {
  const lines = (raw || '').replace(/\r\n/g, '\n').split('\n');
  const paragraphs: JSONContent[] = lines.map((line) => {
    if (!line) return { type: 'paragraph' };
    const inlineNodes: JSONContent[] = [];
    WIKI_TOKEN_GLOBAL_RE.lastIndex = 0;
    let lastIdx = 0;
    let match: RegExpExecArray | null = WIKI_TOKEN_GLOBAL_RE.exec(line);
    while (match) {
      const start = match.index;
      if (start > lastIdx) {
        inlineNodes.push({
          type: 'text',
          text: line.slice(lastIdx, start),
        });
      }
      const term = (match[1] ?? '').trim();
      const resolved = resolveWikiLinkTerm(
        term,
        entities,
        chapters,
        foreshadowings,
      );
      if (resolved) {
        inlineNodes.push({
          type: 'wikiLink',
          attrs: {
            targetType: resolved.targetType,
            targetId: resolved.targetId,
            label: resolved.label,
            entityKind: resolved.entityKind ?? '',
          },
        });
      } else {
        inlineNodes.push({
          type: 'wikiLink',
          attrs: {
            targetType: 'entity',
            targetId: '',
            label: term,
            entityKind: 'lore',
          },
        });
      }
      lastIdx = start + match[0].length;
      match = WIKI_TOKEN_GLOBAL_RE.exec(line);
    }
    if (lastIdx < line.length) {
      inlineNodes.push({ type: 'text', text: line.slice(lastIdx) });
    }
    return {
      type: 'paragraph',
      content: inlineNodes.length > 0 ? inlineNodes : undefined,
    };
  });

  return {
    type: 'doc',
    content: paragraphs.length > 0 ? paragraphs : [{ type: 'paragraph' }],
  };
}

function tipTapDocToMarkdown(doc: JSONContent): string {
  const blocks = doc.content ?? [];
  const lines = blocks.map((block) => {
    const parts: string[] = [];
    const walk = (node: JSONContent) => {
      if (node.type === 'text' && typeof node.text === 'string') {
        parts.push(node.text);
        return;
      }
      if (node.type === 'wikiLink') {
        const label = String(node.attrs?.label ?? '').trim();
        if (label) parts.push(`[[${label}]]`);
        return;
      }
      if (node.type === 'hardBreak') {
        parts.push('\n');
        return;
      }
      if (Array.isArray(node.content)) {
        for (const child of node.content) walk(child);
      }
    };
    walk(block);
    return parts.join('');
  });
  return lines.join('\n');
}

export function CodexRichTextEditor({
  entityKey,
  value,
  onChange,
  entities,
  chapters,
  foreshadowings,
  onJumpLink,
  placeholder = '记录外貌、性格弧光、过往秘辛… 输入 [[ 或中文 【【 联想词条，完成后按 Ctrl+左键跳转',
}: CodexRichTextEditorProps) {
  const [wikiState, setWikiState] = useState<WikiLinkPopupState | null>(null);
  const wikiStateRef = useRef<WikiLinkPopupState | null>(null);
  const entitiesRef = useRef(entities);
  const chaptersRef = useRef(chapters);
  const foreshadowingsRef = useRef(foreshadowings);
  const editorRef = useRef<Editor | null>(null);
  const lastSerializedRef = useRef<string>(value);
  const loadedKeyRef = useRef<string>('');
  const isComposingRef = useRef(false);

  wikiStateRef.current = wikiState;
  entitiesRef.current = entities;
  chaptersRef.current = chapters;
  foreshadowingsRef.current = foreshadowings;

  const insertWikiCandidate = useCallback((item: WikiLinkCandidate) => {
    const currentEditor = editorRef.current;
    const currentWiki = wikiStateRef.current;
    if (!currentEditor || !currentWiki) return;

    currentEditor
      .chain()
      .focus()
      .deleteRange({
        from: currentWiki.rangeFrom,
        to: currentWiki.rangeTo,
      })
      .insertWikiLink({
        targetType: item.targetType,
        targetId: item.targetId,
        label: item.label,
        entityKind: item.entityKind ?? '',
      })
      .run();

    setWikiState(null);
  }, []);

  const evaluateWikiTrigger = useCallback((currentEditor: Editor) => {
    if (isComposingRef.current) {
      setWikiState(null);
      return;
    }
    const { selection } = currentEditor.state;
    if (!selection.empty) {
      setWikiState(null);
      return;
    }
    const { $from } = selection;
    const textBefore = $from.parent.textBetween(
      Math.max(0, $from.parentOffset - 42),
      $from.parentOffset,
      undefined,
      '\ufffc',
    );

    // 检测闭合的 [[词条]] / 【【词条】】 自动转为行内超链接
    const closedMatch = textBefore.match(WIKI_CLOSED_TOKEN_RE);
    if (closedMatch) {
      const term = (closedMatch[1] ?? '').trim();
      const resolved = resolveWikiLinkTerm(
        term,
        entitiesRef.current,
        chaptersRef.current,
        foreshadowingsRef.current,
      );
      if (resolved) {
        const rangeTo = selection.from;
        const rangeFrom = rangeTo - closedMatch[0].length;
        setWikiState(null);
        currentEditor
          .chain()
          .deleteRange({ from: rangeFrom, to: rangeTo })
          .insertWikiLink({
            targetType: resolved.targetType,
            targetId: resolved.targetId,
            label: resolved.label,
            entityKind: resolved.entityKind ?? '',
          })
          .run();
        return;
      }
    }

    // 检测 [[ 或中文 【【 触发词条联想
    const openMatch = textBefore.match(WIKI_OPEN_TRIGGER_RE);
    if (!openMatch) {
      setWikiState(null);
      return;
    }

    const query = openMatch[1] ?? '';
    const rangeTo = selection.from;
    const rangeFrom = rangeTo - openMatch[0].length;
    const coords = currentEditor.view.coordsAtPos(rangeTo);
    const popupWidth = 292;
    const clampedLeft = Math.max(
      12,
      Math.min(window.innerWidth - popupWidth - 12, coords.left),
    );
    const preferredTop = coords.bottom + 8;
    const clampedTop =
      preferredTop + 264 > window.innerHeight
        ? Math.max(64, coords.top - 252)
        : preferredTop;

    const items = buildWikiLinkCandidates(
      entitiesRef.current,
      chaptersRef.current,
      foreshadowingsRef.current,
      query,
    );
    setWikiState((prev) => ({
      query,
      rangeFrom,
      rangeTo,
      top: clampedTop,
      left: clampedLeft,
      items,
      selectedIndex:
        prev && prev.selectedIndex < items.length ? prev.selectedIndex : 0,
    }));
  }, []);

  const editor = useEditor({
    shouldRerenderOnTransaction: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
      }),
      Placeholder.configure({ placeholder }),
      WikiLink,
    ],
    content: markdownToTipTapDoc(value, entities, chapters, foreshadowings),
    editorProps: {
      attributes: {
        spellcheck: 'false',
        'aria-label': '详细世界观档案',
      },
      handleKeyDown: (_view, event) => {
        const currentWiki = wikiStateRef.current;
        if (!currentWiki) return false;
        if (event.key === 'Escape') {
          event.preventDefault();
          setWikiState(null);
          return true;
        }
        if (currentWiki.items.length === 0) return false;
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setWikiState((prev) =>
            prev
              ? {
                  ...prev,
                  selectedIndex: (prev.selectedIndex + 1) % prev.items.length,
                }
              : null,
          );
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setWikiState((prev) =>
            prev
              ? {
                  ...prev,
                  selectedIndex:
                    (prev.selectedIndex - 1 + prev.items.length) %
                    prev.items.length,
                }
              : null,
          );
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          const picked = currentWiki.items[currentWiki.selectedIndex];
          if (picked) {
            event.preventDefault();
            insertWikiCandidate(picked);
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      if (isComposingRef.current) return;
      const serialized = tipTapDocToMarkdown(currentEditor.getJSON());
      lastSerializedRef.current = serialized;
      onChange(serialized);
      evaluateWikiTrigger(currentEditor);
    },
    onSelectionUpdate: ({ editor: currentEditor }) => {
      evaluateWikiTrigger(currentEditor);
    },
    onBlur: () => {
      setTimeout(() => setWikiState(null), 160);
    },
  });

  editorRef.current = editor;

  // 监听中文 IME 合成事件：中文输入【【结束时立即检测触发联想
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onCompStart = () => {
      isComposingRef.current = true;
    };
    const onCompEnd = () => {
      isComposingRef.current = false;
      const serialized = tipTapDocToMarkdown(editor.getJSON());
      lastSerializedRef.current = serialized;
      onChange(serialized);
      evaluateWikiTrigger(editor);
    };
    dom.addEventListener('compositionstart', onCompStart);
    dom.addEventListener('compositionend', onCompEnd);
    return () => {
      dom.removeEventListener('compositionstart', onCompStart);
      dom.removeEventListener('compositionend', onCompEnd);
    };
  }, [editor, evaluateWikiTrigger, onChange]);

  // 切换词条或外部重置 value 时载入新内容
  useEffect(() => {
    if (!editor) return;
    if (loadedKeyRef.current === entityKey && value === lastSerializedRef.current) {
      return;
    }
    loadedKeyRef.current = entityKey;
    lastSerializedRef.current = value;
    editor.commands.setContent(
      markdownToTipTapDoc(
        value,
        entitiesRef.current,
        chaptersRef.current,
        foreshadowingsRef.current,
      ),
      false,
    );
    setWikiState(null);
  }, [editor, entityKey, value]);

  const handleDomClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const linkEl = target?.closest<HTMLElement>('[data-wikilink-id]');
    if (!linkEl) return;
    if (!e.ctrlKey && !e.metaKey) return;

    e.preventDefault();
    e.stopPropagation();

    const label = linkEl.getAttribute('data-wikilink-label') ?? '';
    let targetId = linkEl.getAttribute('data-wikilink-id') ?? '';
    const rawType = linkEl.getAttribute('data-wikilink-type');
    let targetType: WikiLinkTargetType =
      rawType === 'chapter' || rawType === 'foreshadow' ? rawType : 'entity';

    if (!targetId && label) {
      const resolved = resolveWikiLinkTerm(
        label,
        entitiesRef.current,
        chaptersRef.current,
        foreshadowingsRef.current,
      );
      if (resolved) {
        targetId = resolved.targetId;
        targetType = resolved.targetType;
      }
    }
    if (targetId) {
      onJumpLink(targetType, targetId, label);
    }
  };

  return (
    <div className="relative flex flex-col gap-1.5 text-[12px]">
      <div className="flex items-center justify-between gap-2">
        <span style={{ color: 'var(--text-muted)' }}>
          详细世界观档案（输入 [[ 或中文 【【 引用词条，按 Ctrl+左键跳转）
        </span>
        <button
          type="button"
          onClick={() => {
            if (!editor) return;
            editor.chain().focus().insertContent('[[').run();
            evaluateWikiTrigger(editor);
          }}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium hover:opacity-85"
          style={{
            backgroundColor: 'var(--color-lore-bg)',
            color: 'var(--color-lore)',
          }}
        >
          <Link2 className="h-3 w-3" />
          插入引用
        </button>
      </div>

      <div
        onClick={handleDomClick}
        className="inkisle-codex-editor font-serif-literary rounded-[12px] p-3.5 transition-colors focus-within:border-[var(--border-strong)]"
        style={{
          backgroundColor: 'var(--bg-base)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <EditorContent editor={editor} />
      </div>

      <WikiLinkPopup
        state={wikiState}
        onSelect={insertWikiCandidate}
        onHoverIndex={(idx) =>
          setWikiState((prev) =>
            prev ? { ...prev, selectedIndex: idx } : null,
          )
        }
      />
    </div>
  );
}
