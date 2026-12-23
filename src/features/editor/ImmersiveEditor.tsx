import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import {
  EditorContextMenu,
  type EditorContextMenuState,
} from '@/features/editor/EditorContextMenu';
import {
  EntityAutoHighlight,
  entityAutoHighlightKey,
} from '@/features/editor/extensions/EntityAutoHighlight';
import { EntityMention } from '@/features/editor/extensions/EntityMention';
import { ForeshadowMark } from '@/features/editor/extensions/ForeshadowMark';
import {
  WikiLink,
  type WikiLinkTargetType,
} from '@/features/editor/extensions/WikiLink';
import {
  MentionPopup,
  type MentionPopupState,
} from '@/features/editor/MentionPopup';
import {
  WikiLinkPopup,
  type WikiLinkPopupState,
} from '@/features/editor/WikiLinkPopup';
import { MicroOutlineCard } from '@/features/editor/MicroOutlineCard';
import {
  SelectionForeshadowBubble,
  type SelectionBubblePosition,
} from '@/features/editor/SelectionForeshadowBubble';
import { createId } from '@/lib/device';
import {
  buildWikiLinkCandidates,
  resolveWikiLinkTerm,
  type WikiLinkCandidate,
} from '@/lib/wikiLinks';
import { countTipTapWords } from '@/lib/wordCount';
import { useBookStore } from '@/stores/bookStore';
import {
  getSavePolicyOption,
  useSavePolicyStore,
} from '@/stores/savePolicyStore';
import { useUiStore, type InlineHighlightStyle } from '@/stores/uiStore';
import type { Entity, EntityKind } from '@/types/schema';

interface ImmersiveEditorProps {
  onRegisterFlush: (flushFn: () => Promise<boolean>) => void;
}

const LOCAL_SYNC_DEBOUNCE_MS = 260;
const MENTION_TRIGGER_REGEX = /(?:^|[\s，。！？、；：“”‘’（）()「」])([@#])([^\s@#]{0,16})$/;
const WIKI_TRIGGER_REGEX = /\[\[([^\[\]\n]{0,24})$/;
const WIKI_CLOSED_REGEX = /\[\[([^\[\]\n]{1,32})\]\]$/;

const HIGHLIGHT_STYLE_OPTIONS: ReadonlyArray<{
  id: InlineHighlightStyle;
  label: string;
  desc: string;
}> = [
  { id: 'classic', label: '原版浅底', desc: '浅底色块 + 彩字底线（还原原型）' },
  { id: 'underline', label: '细线批注', desc: '仅保留彩色底线，文字保持原色' },
  { id: 'tint', label: '柔光标记', desc: '莫兰迪荧光笔底纹，无下划线' },
  { id: 'badge', label: '圆角徽章', desc: '圆点 + 细描边胶囊词条' },
];

function filterEntitiesForTrigger(
  entities: Entity[],
  trigger: '@' | '#',
  query: string,
): Entity[] {
  const q = query.trim().toLowerCase();
  const candidates = entities.filter((ent) =>
    trigger === '@'
      ? ent.kind === 'character'
      : ent.kind === 'location' || ent.kind === 'lore',
  );
  if (!q) return candidates.slice(0, 8);
  return candidates
    .filter(
      (ent) =>
        ent.name.toLowerCase().includes(q) ||
        ent.aliases.some((alias) => alias.toLowerCase().includes(q)) ||
        ent.summary.toLowerCase().includes(q),
    )
    .slice(0, 8);
}

export function ImmersiveEditor({ onRegisterFlush }: ImmersiveEditorProps) {
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const externalRevision = useBookStore((state) => state.externalRevision);
  const entities = useBookStore((state) => state.entities);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const updateChapterLocal = useBookStore((state) => state.updateChapterLocal);
  const persistChapter = useBookStore((state) => state.persistChapter);
  const createForeshadowing = useBookStore(
    (state) => state.createForeshadowing,
  );
  const setActiveChapter = useBookStore((state) => state.setActiveChapter);

  const openDrawerAndFocus = useUiStore((state) => state.openDrawerAndFocus);
  const jumpToCodexItem = useUiStore((state) => state.jumpToCodexItem);
  const pendingEditorLocate = useUiStore((state) => state.pendingEditorLocate);
  const clearEditorLocate = useUiStore((state) => state.clearEditorLocate);
  const typewriterMode = useUiStore((state) => state.typewriterMode);
  const toggleTypewriterMode = useUiStore((state) => state.toggleTypewriterMode);
  const miniMode = useUiStore((state) => state.miniMode);
  const showInlineHighlights = useUiStore(
    (state) => state.showInlineHighlights,
  );
  const toggleInlineHighlights = useUiStore(
    (state) => state.toggleInlineHighlights,
  );
  const inlineHighlightStyle = useUiStore(
    (state) => state.inlineHighlightStyle,
  );
  const setInlineHighlightStyle = useUiStore(
    (state) => state.setInlineHighlightStyle,
  );
  const setSearchModalOpen = useUiStore((state) => state.setSearchModalOpen);
  const setAiModalOpen = useUiStore((state) => state.setAiModalOpen);
  const showToast = useUiStore((state) => state.showToast);

  const savePolicyId = useSavePolicyStore((state) => state.policyId);

  const activeChapter =
    chapters.find((ch) => ch.id === activeChapterId) ?? null;

  const [titleFocused, setTitleFocused] = useState(false);
  const [highlightMenuOpen, setHighlightMenuOpen] = useState(false);
  const [selectionBubble, setSelectionBubble] =
    useState<SelectionBubblePosition | null>(null);
  const [mentionState, setMentionState] = useState<MentionPopupState | null>(
    null,
  );
  const [wikiLinkState, setWikiLinkState] =
    useState<WikiLinkPopupState | null>(null);
  const [contextMenu, setContextMenu] =
    useState<EditorContextMenuState | null>(null);

  const activeChapterIdRef = useRef<string | null>(activeChapterId);
  const loadedChapterKeyRef = useRef<string | null>(null);
  const isComposingRef = useRef<boolean>(false);
  const localSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editVersionRef = useRef(0);
  const dirtyChapterIdRef = useRef<string | null>(null);
  const savePolicyIdRef = useRef(savePolicyId);
  const highlightMenuRef = useRef<HTMLDivElement | null>(null);
  const entitiesRef = useRef<Entity[]>(entities);
  const chaptersRef = useRef(chapters);
  const foreshadowingsRef = useRef(foreshadowings);
  const mentionStateRef = useRef<MentionPopupState | null>(mentionState);
  const wikiLinkStateRef = useRef<WikiLinkPopupState | null>(wikiLinkState);
  const editorRef = useRef<Editor | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const typewriterModeRef = useRef<boolean>(typewriterMode);
  const showInlineHighlightsRef = useRef<boolean>(showInlineHighlights);

  activeChapterIdRef.current = activeChapterId;
  savePolicyIdRef.current = savePolicyId;
  entitiesRef.current = entities;
  chaptersRef.current = chapters;
  foreshadowingsRef.current = foreshadowings;
  mentionStateRef.current = mentionState;
  wikiLinkStateRef.current = wikiLinkState;
  typewriterModeRef.current = typewriterMode;
  showInlineHighlightsRef.current = showInlineHighlights;

  const centerCursorIfTypewriter = useCallback((currentEditor: Editor) => {
    if (!typewriterModeRef.current || isComposingRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const { from } = currentEditor.state.selection;
    try {
      const coords = currentEditor.view.coordsAtPos(from);
      const rect = container.getBoundingClientRect();
      const targetCenter = rect.top + rect.height * 0.45;
      const delta = coords.top - targetCenter;
      if (Math.abs(delta) > 22) {
        container.scrollBy({ top: delta, behavior: 'smooth' });
      }
    } catch {
      // 忽略越界坐标
    }
  }, []);

  const syncEditorToStoreNow = useCallback(() => {
    if (localSyncTimerRef.current) {
      clearTimeout(localSyncTimerRef.current);
      localSyncTimerRef.current = null;
    }
    const currentEditor = editorRef.current;
    const chapterId = activeChapterIdRef.current;
    if (!currentEditor || !chapterId) return;
    const json = currentEditor.getJSON() as Record<string, unknown>;
    const wordCount = countTipTapWords(json);
    updateChapterLocal(chapterId, { contentJson: json, wordCount });
  }, [updateChapterLocal]);

  const flushPendingSave = useCallback(async () => {
    if (isComposingRef.current) return false;
    if (localSyncTimerRef.current) {
      syncEditorToStoreNow();
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (maxWaitTimerRef.current) {
      clearTimeout(maxWaitTimerRef.current);
      maxWaitTimerRef.current = null;
    }
    const targetId = dirtyChapterIdRef.current;
    if (!targetId) return true;
    const version = editVersionRef.current;
    if (!(await persistChapter(targetId))) {
      showToast('本章保存失败，修改仍保留在编辑器中，请重试保存');
      return false;
    }
    if (version !== editVersionRef.current) return false;
    dirtyChapterIdRef.current = null;
    return true;
  }, [persistChapter, showToast, syncEditorToStoreNow]);

  const schedulePersist = useCallback(
    (chapterId: string) => {
      editVersionRef.current += 1;
      dirtyChapterIdRef.current = chapterId;
      const policy = getSavePolicyOption(savePolicyIdRef.current);

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      // 手动保存模式：仅标记脏状态，不自动定时写盘
      if (policy.debounceMs === null) {
        if (maxWaitTimerRef.current) {
          clearTimeout(maxWaitTimerRef.current);
          maxWaitTimerRef.current = null;
        }
        return;
      }

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void flushPendingSave();
      }, policy.debounceMs);

      if (policy.maxWaitMs !== null && !maxWaitTimerRef.current) {
        maxWaitTimerRef.current = setTimeout(() => {
          maxWaitTimerRef.current = null;
          void flushPendingSave();
        }, policy.maxWaitMs);
      }
    },
    [flushPendingSave],
  );

  // 切后台或窗口失焦时，按护盘策略自动静默落盘防丢稿
  useEffect(() => {
    const handleBackgroundFlush = () => {
      const policy = getSavePolicyOption(savePolicyIdRef.current);
      if (policy.flushOnBlur && dirtyChapterIdRef.current) {
        void flushPendingSave();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleBackgroundFlush();
      }
    };
    window.addEventListener('blur', handleBackgroundFlush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleBackgroundFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushPendingSave]);

  // 点击外部关闭标注样式选择弹层
  useEffect(() => {
    if (!highlightMenuOpen) return;
    const handleDown = (event: MouseEvent) => {
      if (
        highlightMenuRef.current &&
        !highlightMenuRef.current.contains(event.target as Node)
      ) {
        setHighlightMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleDown);
    return () => window.removeEventListener('mousedown', handleDown);
  }, [highlightMenuOpen]);

  const insertMentionEntity = useCallback((entity: Entity) => {
    const currentEditor = editorRef.current;
    const currentMention = mentionStateRef.current;
    if (!currentEditor || !currentMention) return;

    currentEditor
      .chain()
      .focus()
      .deleteRange({
        from: currentMention.rangeFrom,
        to: currentMention.rangeTo,
      })
      .insertEntityMention({
        entityId: entity.id,
        entityKind: entity.kind,
        label: entity.name,
      })
      .run();

    setMentionState(null);
  }, []);

  const insertWikiLinkCandidate = useCallback((item: WikiLinkCandidate) => {
    const currentEditor = editorRef.current;
    const currentWiki = wikiLinkStateRef.current;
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

    setWikiLinkState(null);
  }, []);

  const evaluateMentionTrigger = useCallback((currentEditor: Editor) => {
    if (isComposingRef.current) {
      setMentionState(null);
      setWikiLinkState(null);
      return;
    }

    const { selection } = currentEditor.state;
    if (!selection.empty) {
      setMentionState(null);
      setWikiLinkState(null);
      return;
    }

    const { $from } = selection;
    const textBefore = $from.parent.textBetween(
      Math.max(0, $from.parentOffset - 38),
      $from.parentOffset,
      undefined,
      '\ufffc',
    );

    // 优先检测完整闭合的 [[词条]] 并自动转为可跳转双链节点
    const closedMatch = textBefore.match(WIKI_CLOSED_REGEX);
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
        setWikiLinkState(null);
        setMentionState(null);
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

    // 检测 [[ 触发 Obsidian 风格双向引用联想
    const wikiMatch = textBefore.match(WIKI_TRIGGER_REGEX);
    if (wikiMatch) {
      const query = wikiMatch[1] ?? '';
      const rangeTo = selection.from;
      const rangeFrom = rangeTo - (2 + query.length);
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
      setMentionState(null);
      setWikiLinkState((prev) => ({
        query,
        rangeFrom,
        rangeTo,
        top: clampedTop,
        left: clampedLeft,
        items,
        selectedIndex:
          prev && prev.selectedIndex < items.length ? prev.selectedIndex : 0,
      }));
      return;
    }

    setWikiLinkState(null);

    const match = textBefore.match(MENTION_TRIGGER_REGEX);
    if (!match) {
      setMentionState(null);
      return;
    }

    const trigger = match[1] === '@' ? '@' : '#';
    const query = match[2] ?? '';
    const tokenLength = trigger.length + query.length;
    const rangeTo = selection.from;
    const rangeFrom = rangeTo - tokenLength;

    const coords = currentEditor.view.coordsAtPos(rangeTo);
    const popupWidth = 264;
    const clampedLeft = Math.max(
      12,
      Math.min(window.innerWidth - popupWidth - 12, coords.left),
    );
    const preferredTop = coords.bottom + 8;
    const clampedTop =
      preferredTop + 240 > window.innerHeight
        ? Math.max(64, coords.top - 230)
        : preferredTop;

    const items = filterEntitiesForTrigger(entitiesRef.current, trigger, query);

    setMentionState((prev) => ({
      trigger,
      query,
      rangeFrom,
      rangeTo,
      top: clampedTop,
      left: clampedLeft,
      items,
      selectedIndex:
        prev && prev.trigger === trigger && prev.selectedIndex < items.length
          ? prev.selectedIndex
          : 0,
    }));
  }, []);

  const evaluateSelectionBubble = useCallback((currentEditor: Editor) => {
    if (isComposingRef.current) {
      setSelectionBubble(null);
      return;
    }

    const { from, to, empty } = currentEditor.state.selection;
    if (empty || to - from < 2) {
      setSelectionBubble(null);
      return;
    }

    const selectedText = currentEditor.state.doc
      .textBetween(from, to, ' ')
      .trim();
    if (selectedText.length < 2) {
      setSelectionBubble(null);
      return;
    }

    const startCoords = currentEditor.view.coordsAtPos(from);
    const endCoords = currentEditor.view.coordsAtPos(to);
    const centerX = (startCoords.left + endCoords.left) / 2;
    const clampedLeft = Math.max(
      84,
      Math.min(window.innerWidth - 84, centerX),
    );
    const top = Math.max(66, Math.min(startCoords.top, endCoords.top) - 46);

    setSelectionBubble({
      top,
      left: clampedLeft,
      text: selectedText,
    });
  }, []);

  useEffect(() => {
    onRegisterFlush(flushPendingSave);
  }, [flushPendingSave, onRegisterFlush]);

  useEffect(() => {
    return () => {
      void flushPendingSave();
    };
  }, [flushPendingSave]);

  const editor = useEditor({
    shouldRerenderOnTransaction: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Placeholder.configure({
        placeholder: '在此静心落笔… 输入 [[ 引用词条跳转，@ 联想角色，# 联想地点与设定',
      }),
      ForeshadowMark,
      EntityMention,
      WikiLink,
      EntityAutoHighlight.configure({
        getEntities: () => entitiesRef.current,
        isEnabled: () => showInlineHighlightsRef.current,
      }),
    ],
    content: activeChapter?.contentJson ?? {
      type: 'doc',
      content: [{ type: 'paragraph' }],
    },
    editorProps: {
      attributes: {
        spellcheck: 'false',
        'aria-label': '小说正文编辑区',
      },
      handleKeyDown: (_view, event) => {
        const currentWiki = wikiLinkStateRef.current;
        if (currentWiki) {
          if (event.key === 'Escape') {
            event.preventDefault();
            setWikiLinkState(null);
            return true;
          }
          if (currentWiki.items.length === 0) return false;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setWikiLinkState((prev) =>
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
            setWikiLinkState((prev) =>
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
              insertWikiLinkCandidate(picked);
              return true;
            }
          }
          return false;
        }

        const currentMention = mentionStateRef.current;
        if (!currentMention) return false;

        if (event.key === 'Escape') {
          event.preventDefault();
          setMentionState(null);
          return true;
        }
        if (currentMention.items.length === 0) {
          return false;
        }
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setMentionState((prev) =>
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
          setMentionState((prev) =>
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
          const picked = currentMention.items[currentMention.selectedIndex];
          if (picked) {
            event.preventDefault();
            insertMentionEntity(picked);
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      if (isComposingRef.current) {
        return;
      }
      const chapterId = activeChapterIdRef.current;
      if (!chapterId) return;

      // 延迟 260ms 同步 JSON 与字数统计，避免每次按键触发全树序列化与跨组件重渲染
      dirtyChapterIdRef.current = chapterId;
      if (localSyncTimerRef.current) {
        clearTimeout(localSyncTimerRef.current);
      }
      localSyncTimerRef.current = setTimeout(() => {
        localSyncTimerRef.current = null;
        if (activeChapterIdRef.current !== chapterId || currentEditor.isDestroyed) return;
        const json = currentEditor.getJSON() as Record<string, unknown>;
        const wordCount = countTipTapWords(json);
        updateChapterLocal(chapterId, { contentJson: json, wordCount });
      }, LOCAL_SYNC_DEBOUNCE_MS);

      schedulePersist(chapterId);
      evaluateMentionTrigger(currentEditor);
      centerCursorIfTypewriter(currentEditor);
    },
    onSelectionUpdate: ({ editor: currentEditor }) => {
      evaluateSelectionBubble(currentEditor);
      evaluateMentionTrigger(currentEditor);
      centerCursorIfTypewriter(currentEditor);
    },
    onBlur: () => {
      setTimeout(() => {
        setSelectionBubble(null);
        setMentionState(null);
        setWikiLinkState(null);
      }, 150);
    },
  });

  editorRef.current = editor;

  // 实体列表或正文标注开关变化时刷新 ProseMirror 自动标注装饰层
  useEffect(() => {
    if (!editor) return;
    const tr = editor.state.tr.setMeta(entityAutoHighlightKey, true);
    tr.setMeta('addToHistory', false);
    editor.view.dispatch(tr);
  }, [editor, entities, showInlineHighlights]);

  // 监听 ProseMirror DOM 原生 IME 合成事件，确保中文输入法无跳光标
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;

    const handleCompositionStart = () => {
      isComposingRef.current = true;
      setSelectionBubble(null);
      setMentionState(null);
    };

    const handleCompositionEnd = () => {
      isComposingRef.current = false;
      const chapterId = activeChapterIdRef.current;
      if (!chapterId) return;

      const json = editor.getJSON() as Record<string, unknown>;
      const wordCount = countTipTapWords(json);
      updateChapterLocal(chapterId, { contentJson: json, wordCount });
      schedulePersist(chapterId);
      evaluateMentionTrigger(editor);
    };

    dom.addEventListener('compositionstart', handleCompositionStart);
    dom.addEventListener('compositionend', handleCompositionEnd);

    return () => {
      dom.removeEventListener('compositionstart', handleCompositionStart);
      dom.removeEventListener('compositionend', handleCompositionEnd);
    };
  }, [editor, evaluateMentionTrigger, schedulePersist, updateChapterLocal]);

  // 仅在切换章节或发生远端同步/快照还原时载入新内容，避免本地打字跳光标
  useEffect(() => {
    if (!editor || !activeChapter) return;
    const loadKey = `${activeChapter.id}:${externalRevision}`;
    if (loadedChapterKeyRef.current === loadKey) return;

    loadedChapterKeyRef.current = loadKey;
    editor.commands.setContent(activeChapter.contentJson, false);
    setSelectionBubble(null);
    setMentionState(null);
  }, [editor, activeChapter, externalRevision]);

  // 双向联动：抽屉中修改伏笔状态或删除伏笔时，即时同步正文 ForeshadowMark 样式并落盘
  useEffect(() => {
    if (!editor || !activeChapterId) return;
    const markType = editor.schema.marks.foreshadow;
    if (!markType) return;

    const statusById = new Map(foreshadowings.map((f) => [f.id, f.status]));
    const { doc } = editor.state;
    const tr = editor.state.tr;
    let changed = false;

    doc.descendants((node, pos) => {
      if (!node.isText) return;
      for (const mark of node.marks) {
        if (mark.type !== markType) continue;
        const fsId =
          typeof mark.attrs.foreshadowId === 'string'
            ? mark.attrs.foreshadowId
            : null;
        if (!fsId) continue;

        const latestStatus = statusById.get(fsId);
        const from = pos;
        const to = pos + node.nodeSize;

        if (!latestStatus) {
          tr.removeMark(from, to, markType);
          changed = true;
        } else if (mark.attrs.status !== latestStatus) {
          tr.removeMark(from, to, markType);
          tr.addMark(
            from,
            to,
            markType.create({ foreshadowId: fsId, status: latestStatus }),
          );
          changed = true;
        }
      }
    });

    if (changed) {
      tr.setMeta('addToHistory', false);
      editor.view.dispatch(tr);
      const updatedJson = editor.getJSON() as Record<string, unknown>;
      updateChapterLocal(activeChapterId, {
        contentJson: updatedJson,
        wordCount: countTipTapWords(updatedJson),
      });
      schedulePersist(activeChapterId);
    }
  }, [
    editor,
    activeChapterId,
    foreshadowings,
    schedulePersist,
    updateChapterLocal,
  ]);

  // 响应从抽屉点击「定位正文」的脉冲定位请求
  useEffect(() => {
    if (!editor || !pendingEditorLocate) return;

    const selector =
      pendingEditorLocate.kind === 'foreshadow'
        ? `[data-foreshadow-id="${CSS.escape(pendingEditorLocate.id)}"]`
        : `[data-entity-id="${CSS.escape(pendingEditorLocate.id)}"]`;

    const timer = setTimeout(() => {
      const targetEl = editor.view.dom.querySelector<HTMLElement>(selector);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetEl.classList.remove('ink-locate-pulse');
        void targetEl.offsetWidth;
        targetEl.classList.add('ink-locate-pulse');
        setTimeout(() => {
          targetEl.classList.remove('ink-locate-pulse');
        }, 3200);
      } else {
        showToast('本章正文中未找到该词条标记');
      }
      clearEditorLocate();
    }, 120);

    return () => clearTimeout(timer);
  }, [editor, pendingEditorLocate, clearEditorLocate, showToast]);

  const handleMarkSelectionAsForeshadow = async (overrideText?: string) => {
    if (!editor || !activeChapter) return;

    const { from, to, empty } = editor.state.selection;
    if (empty) return;

    const excerpt = (
      overrideText ??
      selectionBubble?.text ??
      editor.state.doc.textBetween(from, to, ' ')
    ).trim();
    if (excerpt.length < 2) return;

    const fsId = createId('fs');
    const shortTitle =
      excerpt.length > 16 ? `${excerpt.slice(0, 16)}…` : excerpt;

    editor
      .chain()
      .focus()
      .setForeshadowMark({ foreshadowId: fsId, status: 'planted' })
      .setTextSelection(to)
      .run();

    setSelectionBubble(null);

    const updatedJson = editor.getJSON() as Record<string, unknown>;
    updateChapterLocal(activeChapter.id, {
      contentJson: updatedJson,
      wordCount: countTipTapWords(updatedJson),
    });

    await createForeshadowing({
      id: fsId,
      title: shortTitle,
      excerpt,
      plantedChapterId: activeChapter.id,
    });
    if (!(await persistChapter(activeChapter.id))) {
      showToast('正文标记尚未保存，请重试');
      return;
    }

    openDrawerAndFocus('foreshadow', fsId);
    showToast('✦ 已标记为伏笔并同步至右侧抽屉与大纲');
  };

  const handleEditorContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!editor) return;
    event.preventDefault();
    const { from, to, empty } = editor.state.selection;
    const selectedText = empty
      ? ''
      : editor.state.doc.textBetween(from, to, '\n');

    setSelectionBubble(null);
    setMentionState(null);
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      hasSelection: !empty,
      selectedText,
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
    });
  };

  const handleContextCopy = async (cut: boolean) => {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    if (empty) return;
    const text = editor.state.doc.textBetween(from, to, '\n');
    try {
      await navigator.clipboard.writeText(text);
      if (cut) {
        editor.chain().focus().deleteSelection().run();
        showToast('已剪切到剪贴板');
      } else {
        showToast('已复制到剪贴板');
      }
    } catch {
      showToast(
        cut
          ? '无法写入剪贴板，请使用快捷键 Ctrl+X'
          : '无法写入剪贴板，请使用快捷键 Ctrl+C',
      );
    }
  };

  const handleContextPaste = async (plainText: boolean) => {
    if (!editor) return;
    try {
      const raw = await navigator.clipboard.readText();
      if (!raw) {
        showToast('剪贴板为空');
        return;
      }
      const normalized = raw.replace(/\r\n/g, '\n');
      if (plainText) {
        const clean = normalized.replace(/\n{2,}/g, '\n').trim();
        editor.chain().focus().insertContent(clean).run();
        showToast('已粘贴纯文本');
        return;
      }
      const paragraphs = normalized.split('\n');
      if (paragraphs.length > 1) {
        editor
          .chain()
          .focus()
          .insertContent(
            paragraphs.map((line) => ({
              type: 'paragraph',
              content: line ? [{ type: 'text', text: line }] : [],
            })),
          )
          .run();
      } else {
        editor.chain().focus().insertContent(normalized).run();
      }
    } catch {
      showToast('浏览器限制读取剪贴板，请直接使用 Ctrl+V 粘贴');
    }
  };

  const handleInsertMentionTrigger = (trigger: '@' | '#') => {
    if (!editor) return;
    editor.chain().focus().insertContent(trigger).run();
    evaluateMentionTrigger(editor);
  };

  const handleEditorDomClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const wikiEl = target.closest<HTMLElement>('[data-wikilink-id]');
    if (wikiEl) {
      const targetId = wikiEl.getAttribute('data-wikilink-id') ?? '';
      const rawType = wikiEl.getAttribute('data-wikilink-type');
      const targetType: WikiLinkTargetType =
        rawType === 'chapter' || rawType === 'foreshadow' ? rawType : 'entity';
      const label = wikiEl.getAttribute('data-wikilink-label') ?? '';
      if (!targetId) return;

      if (targetType === 'chapter') {
        void flushPendingSave().then(() => {
          setActiveChapter(targetId);
          showToast(`已跳转至章节「${label || '目标章节'}」`);
        });
        return;
      }

      if (event.altKey) {
        if (targetType === 'foreshadow') {
          openDrawerAndFocus('foreshadow', targetId);
        } else {
          const kindAttr = wikiEl.getAttribute('data-wikilink-kind');
          const kind: EntityKind =
            kindAttr === 'location' || kindAttr === 'lore'
              ? kindAttr
              : 'character';
          openDrawerAndFocus(kind, targetId);
        }
        return;
      }

      jumpToCodexItem(targetType, targetId);
      showToast(`已跳转至词条「${label}」（按 Alt+点击可在右侧抽屉速览）`);
      return;
    }

    const fsEl = target.closest<HTMLElement>('[data-foreshadow-id]');
    if (fsEl) {
      const fsId = fsEl.getAttribute('data-foreshadow-id');
      if (fsId) {
        openDrawerAndFocus('foreshadow', fsId);
      }
      return;
    }

    const entEl = target.closest<HTMLElement>('[data-entity-id]');
    if (entEl) {
      const entityId = entEl.getAttribute('data-entity-id');
      const kindAttr = entEl.getAttribute('data-entity-kind');
      const kind: EntityKind =
        kindAttr === 'location' || kindAttr === 'lore' ? kindAttr : 'character';
      if (entityId) {
        openDrawerAndFocus(kind, entityId);
      }
    }
  };

  const handleTitleChange = (nextTitle: string) => {
    if (!activeChapter) return;
    updateChapterLocal(activeChapter.id, { title: nextTitle });
    schedulePersist(activeChapter.id);
  };

  const handleSummaryChange = (nextSummary: string) => {
    if (!activeChapter) return;
    updateChapterLocal(activeChapter.id, { summary: nextSummary });
    schedulePersist(activeChapter.id);
  };

  if (!activeChapter) {
    return (
      <div
        className="paper-grain flex flex-1 items-center justify-center text-sm"
        style={{ color: 'var(--text-muted)' }}
      >
        暂无章节，请点击左侧「+ 新建」开始创作。
      </div>
    );
  }

  const estimatedMinutes = Math.max(
    1,
    Math.ceil(activeChapter.wordCount / 360),
  );

  return (
    <main className="paper-grain relative flex flex-1 overflow-hidden">
      <div
        ref={scrollContainerRef}
        className={`flex flex-1 justify-center overflow-y-auto ${
          miniMode
            ? `px-4 pt-3 sm:px-6 ${typewriterMode ? 'pb-[42vh]' : 'pb-16'}`
            : `px-4 pt-6 sm:px-7 md:pt-8 ${typewriterMode ? 'pb-[46vh]' : 'pb-28 md:pb-32'}`
        }`}
      >
        <motion.article
          key={activeChapter.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          className="w-full transition-[max-width] duration-300 ease-out"
          style={{
            maxWidth: miniMode ? '680px' : 'var(--editor-page-width)',
          }}
        >
          {/* 可折叠「本章微纲」胶囊（极简小窗隐藏，保持纯纸面） */}
          {!miniMode ? (
            <MicroOutlineCard
              chapter={activeChapter}
              onSummaryChange={handleSummaryChange}
            />
          ) : null}

          {/* 居中文稿纸面 */}
          <div
            className={
              miniMode
                ? 'px-1 py-2 transition-colors'
                : 'rounded-[22px] px-5 py-7 transition-colors sm:px-9 sm:py-9'
            }
            style={
              miniMode
                ? undefined
                : {
                    backgroundColor: 'var(--sheet-ambient)',
                    border: '1px solid var(--border-subtle)',
                    boxShadow: 'var(--shadow-sm)',
                  }
            }
          >
            {/* 章节标题输入 */}
            <div className={miniMode ? 'relative mb-4' : 'relative mb-6'}>
              <input
                type="text"
                value={activeChapter.title}
                onChange={(e) => handleTitleChange(e.target.value)}
                onFocus={() => setTitleFocused(true)}
                onBlur={() => setTitleFocused(false)}
                placeholder="输入章节标题…"
                aria-label="章节标题"
                className={
                  miniMode
                    ? 'inkisle-chapter-title w-full bg-transparent py-0.5 text-[19px] font-semibold tracking-[0.02em] outline-none sm:text-[21px]'
                    : 'inkisle-chapter-title w-full bg-transparent py-1 text-[23px] font-semibold tracking-[0.03em] outline-none sm:text-[28px]'
                }
                style={{ color: 'var(--text-primary)' }}
              />
              <motion.div
                initial={false}
                animate={{
                  scaleX: titleFocused ? 1 : 0,
                  opacity: titleFocused ? 1 : 0,
                }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="h-[1.5px] w-full origin-left rounded-full"
                style={{ backgroundColor: 'var(--border-strong)' }}
              />
            </div>

            {/* TipTap 沉浸正文编辑器 */}
            <div
              className={`inkisle-editor ${
                showInlineHighlights
                  ? `inkisle-editor--hl-${inlineHighlightStyle}`
                  : 'inkisle-editor--plain'
              }`}
              onClick={handleEditorDomClick}
              onContextMenu={handleEditorContextMenu}
            >
              <EditorContent editor={editor} />
            </div>

            {/* 纸面底部极简状态条 */}
            {miniMode ? (
              <footer
                className="mt-8 flex items-center justify-between gap-2 pt-3 text-[11px] opacity-45 transition-opacity hover:opacity-100"
                style={{
                  borderTop: '1px dashed var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <span className="tabular-nums">
                  {activeChapter.wordCount} 字 · 约 {estimatedMinutes} 分钟阅读
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showInlineHighlights;
                      toggleInlineHighlights(next);
                      showToast(
                        next ? '已开启正文词条标注' : '已关闭正文词条标注',
                      );
                    }}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] transition-colors"
                    style={{
                      backgroundColor: showInlineHighlights
                        ? 'var(--color-fs-bg)'
                        : 'var(--bg-subtle)',
                      color: showInlineHighlights
                        ? 'var(--color-fs)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {showInlineHighlights ? '标注：开' : '标注：关'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void flushPendingSave().then((saved) => {
                        if (saved) setAiModalOpen(true, 'continue');
                      });
                    }}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                    style={{
                      backgroundColor: 'var(--color-lore-bg)',
                      color: 'var(--color-lore)',
                    }}
                  >
                    ✦ 续写
                  </button>
                </div>
              </footer>
            ) : (
            <footer
              className="mt-12 flex flex-wrap items-center justify-between gap-2 pt-4 text-[12px]"
              style={{
                borderTop: '1px solid var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums">
                  本章 {activeChapter.wordCount} 字 · 预计阅读约{' '}
                  {estimatedMinutes} 分钟
                </span>
                <div ref={highlightMenuRef} className="relative inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showInlineHighlights;
                      toggleInlineHighlights(next);
                      showToast(
                        next
                          ? '已开启正文词条与伏笔高亮标注'
                          : '已关闭正文高亮标注，进入纯文本校读态',
                      );
                    }}
                    className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                    style={{
                      backgroundColor: showInlineHighlights
                        ? 'var(--color-fs-bg)'
                        : 'var(--bg-subtle)',
                      color: showInlineHighlights
                        ? 'var(--color-fs)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {showInlineHighlights
                      ? `✦ 标注：${
                          HIGHLIGHT_STYLE_OPTIONS.find(
                            (o) => o.id === inlineHighlightStyle,
                          )?.label ?? '原版浅底'
                        }`
                      : '正文标注：关'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setHighlightMenuOpen((prev) => !prev)}
                    title="切换正文标注格式"
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] transition-colors"
                    style={{
                      backgroundColor: highlightMenuOpen
                        ? 'var(--bg-hover)'
                        : 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    样式▾
                  </button>

                  {highlightMenuOpen ? (
                    <div
                      className="absolute bottom-full left-0 z-40 mb-2 w-[236px] rounded-[16px] p-2.5"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        boxShadow: 'var(--shadow-lg)',
                      }}
                    >
                      <div
                        className="mb-1.5 px-1 text-[11px] font-semibold"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        正文词条标注格式
                      </div>
                      <div className="flex flex-col gap-1">
                        {HIGHLIGHT_STYLE_OPTIONS.map((opt) => {
                          const active =
                            showInlineHighlights &&
                            inlineHighlightStyle === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setInlineHighlightStyle(opt.id);
                                setHighlightMenuOpen(false);
                                showToast(`已切换正文标注格式：${opt.label}`);
                              }}
                              className="flex w-full cursor-pointer flex-col items-start rounded-xl px-2.5 py-1.5 text-left transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--color-fs-bg)'
                                  : 'var(--bg-base)',
                                border: active
                                  ? '1px solid var(--color-fs)'
                                  : '1px solid var(--border-subtle)',
                              }}
                            >
                              <span
                                className="text-[12px] font-medium"
                                style={{
                                  color: active
                                    ? 'var(--color-fs)'
                                    : 'var(--text-primary)',
                                }}
                              >
                                {opt.label}
                              </span>
                              <span
                                className="text-[10.5px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {opt.desc}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !typewriterMode;
                    toggleTypewriterMode(next);
                    showToast(
                      next
                        ? '已开启打字机居中模式（光标始终保持视觉中央）'
                        : '已关闭打字机居中模式',
                    );
                  }}
                  className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: typewriterMode
                      ? 'var(--color-loc-bg)'
                      : 'var(--bg-subtle)',
                    color: typewriterMode
                      ? 'var(--color-loc)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {typewriterMode ? '● 打字机居中' : '打字机居中'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void flushPendingSave().then((saved) => {
                      if (saved) setAiModalOpen(true, 'continue');
                    });
                  }}
                  className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--color-lore-bg)',
                    color: 'var(--color-lore)',
                  }}
                >
                  ✦ AI 续写
                </button>
              </div>
              <span className="hidden sm:inline">
                [[ 词条跳转 · 划词「✦ 伏笔」 · @ 角色 / # 设定 · Ctrl/⌘+F 搜索
              </span>
            </footer>
            )}
          </div>
        </motion.article>
      </div>

      {/* 划词浮窗：✦ 标记为伏笔 */}
      <SelectionForeshadowBubble
        bubble={selectionBubble}
        onMarkForeshadow={() => void handleMarkSelectionAsForeshadow()}
      />

      {/* [[...]] 双向词条引用联想浮层 */}
      <WikiLinkPopup
        state={wikiLinkState}
        onSelect={insertWikiLinkCandidate}
        onHoverIndex={(idx) =>
          setWikiLinkState((prev) =>
            prev ? { ...prev, selectedIndex: idx } : null,
          )
        }
      />

      {/* @ / # 实体联想浮层 */}
      <MentionPopup
        state={mentionState}
        onSelect={insertMentionEntity}
        onHoverIndex={(idx) =>
          setMentionState((prev) =>
            prev ? { ...prev, selectedIndex: idx } : null,
          )
        }
      />
      {/* 正文右键上下文菜单 */}
      <EditorContextMenu
        menu={contextMenu}
        showInlineHighlights={showInlineHighlights}
        onClose={() => setContextMenu(null)}
        onCut={() => void handleContextCopy(true)}
        onCopy={() => void handleContextCopy(false)}
        onPaste={(plain) => void handleContextPaste(plain)}
        onSelectAll={() => {
          editor?.chain().focus().selectAll().run();
        }}
        onMarkForeshadow={() =>
          void handleMarkSelectionAsForeshadow(contextMenu?.selectedText)
        }
        onInsertMentionTrigger={handleInsertMentionTrigger}
        onUndo={() => {
          editor?.chain().focus().undo().run();
        }}
        onRedo={() => {
          editor?.chain().focus().redo().run();
        }}
        onOpenSearch={() => setSearchModalOpen(true)}
        onToggleHighlights={() => {
          const next = !showInlineHighlights;
          toggleInlineHighlights(next);
          showToast(
            next
              ? '已开启正文词条与伏笔高亮标注'
              : '已关闭正文高亮标注，进入纯文本校读态',
          );
        }}
      />
    </main>
  );
}
