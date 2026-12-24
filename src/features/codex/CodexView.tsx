import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  Feather,
  Flag,
  Globe,
  ImagePlus,
  Link2,
  MapPin,
  Plus,
  Search,
  Smile,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { InkEmptyIllustration } from '@/app/InkEmptyIllustration';
import { CodexGraphView } from '@/features/codex/CodexGraphView';
import { CodexTierListView } from '@/features/codex/CodexTierListView';
import { EntityDoubleLinksPanel } from '@/features/codex/EntityDoubleLinksPanel';
import { EntityStageEvolutionPanel } from '@/features/codex/EntityStageEvolutionPanel';
import { StageOrganizerDesk } from '@/features/codex/StageOrganizerDesk';
import { StagePickerModal } from '@/features/codex/StagePickerModal';
import {
  buildWikiLinkCandidates,
  collectBookWikiReferences,
  extractRawWikiLinkTerms,
  resolveWikiLinkTerm,
  type WikiLinkCandidate,
} from '@/lib/wikiLinks';
import { extractPlainTextFromTipTap } from '@/lib/wordCount';
import {
  DEFAULT_STAGES,
  makeStageItemKey,
  useBoardStageStore,
  type StoryStage,
} from '@/stores/boardStageStore';
import { useBookStore } from '@/stores/bookStore';
import {
  CODEX_EMOJI_PRESETS,
  COLOR_TOKEN_STYLES,
  compressImageFileToDataUrl,
  DEFAULT_CODEX_CATEGORIES,
  resolveEntityCategory,
  useCodexMetaStore,
} from '@/stores/codexMetaStore';
import { useUiStore } from '@/stores/uiStore';
import type {
  Entity,
  EntityKind,
  ForeshadowStatus,
  Foreshadowing,
} from '@/types/schema';

interface CodexViewProps {
  onBeforeSwitchChapter: () => Promise<boolean>;
}

type StageFilter = 'all' | 'unassigned' | string;

const FS_STATUS_META: Record<
  ForeshadowStatus,
  { label: string; color: string; bg: string }
> = {
  planted: {
    label: '未回收',
    color: 'var(--color-fs)',
    bg: 'var(--color-fs-bg)',
  },
  hinted: {
    label: '已铺垫',
    color: 'var(--color-hinted)',
    bg: 'var(--color-hinted-bg)',
  },
  resolved: {
    label: '已回收',
    color: 'var(--color-resolved)',
    bg: 'var(--color-resolved-bg)',
  },
};

type SelectedItem =
  | { kind: 'stage'; id: string }
  | { kind: 'entity'; id: string }
  | { kind: 'foreshadow'; id: string }
  | null;

export function CodexView({ onBeforeSwitchChapter }: CodexViewProps) {
  const book = useBookStore((state) => state.book);
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const entities = useBookStore((state) => state.entities);
  const foreshadowings = useBookStore((state) => state.foreshadowings);
  const boardNodes = useBookStore((state) => state.boardNodes);
  const setActiveChapter = useBookStore((state) => state.setActiveChapter);
  const createEntity = useBookStore((state) => state.createEntity);
  const updateEntity = useBookStore((state) => state.updateEntity);
  const deleteEntity = useBookStore((state) => state.deleteEntity);
  const createForeshadowing = useBookStore(
    (state) => state.createForeshadowing,
  );
  const updateForeshadowing = useBookStore(
    (state) => state.updateForeshadowing,
  );
  const cycleForeshadowingStatus = useBookStore(
    (state) => state.cycleForeshadowingStatus,
  );
  const deleteForeshadowing = useBookStore(
    (state) => state.deleteForeshadowing,
  );
  const refreshTrash = useBookStore((state) => state.refreshTrash);

  const stageByBook = useBoardStageStore((state) => state.byBookId);
  const addStage = useBoardStageStore((state) => state.addStage);
  const updateStage = useBoardStageStore((state) => state.updateStage);
  const reorderStages = useBoardStageStore((state) => state.reorderStages);
  const removeStage = useBoardStageStore((state) => state.removeStage);
  const toggleItemInStage = useBoardStageStore(
    (state) => state.toggleItemInStage,
  );
  const moveItemBetweenStages = useBoardStageStore(
    (state) => state.moveItemBetweenStages,
  );
  const toggleGlobalItem = useBoardStageStore(
    (state) => state.toggleGlobalItem,
  );
  const setItemStageNote = useBoardStageStore(
    (state) => state.setItemStageNote,
  );
  const toggleChapterInStage = useBoardStageStore(
    (state) => state.toggleChapterInStage,
  );
  const setStageChapters = useBoardStageStore(
    (state) => state.setStageChapters,
  );

  const setActiveMode = useUiStore((state) => state.setActiveMode);
  const setAiModalOpen = useUiStore((state) => state.setAiModalOpen);
  const viewMode = useUiStore((state) => state.codexViewMode);
  const setCodexViewMode = useUiStore((state) => state.setCodexViewMode);
  const category = useUiStore((state) => state.codexCategoryFilter);
  const setCategory = useUiStore((state) => state.setCodexCategoryFilter);
  const pendingCodexTarget = useUiStore((state) => state.pendingCodexTarget);
  const clearPendingCodexTarget = useUiStore(
    (state) => state.clearPendingCodexTarget,
  );
  const triggerTrashFly = useUiStore((state) => state.triggerTrashFly);
  const showToast = useUiStore((state) => state.showToast);

  const codexMetaByBook = useCodexMetaStore((s) => s.byBookId);
  const setEntityCategory = useCodexMetaStore((s) => s.setEntityCategory);
  const setEntityImage = useCodexMetaStore((s) => s.setEntityImage);
  const setItemIcon = useCodexMetaStore((s) => s.setItemIcon);
  const entityImageInputRef = useRef<HTMLInputElement | null>(null);
  const [iconPickerTarget, setIconPickerTarget] = useState<{
    itemKey: string;
    label: string;
  } | null>(null);
  const [customIconDraft, setCustomIconDraft] = useState('');

  const bookId = book?.id ?? null;
  const bookStages = useMemo<StoryStage[]>(
    () => (bookId ? stageByBook[bookId]?.stages : undefined) ?? DEFAULT_STAGES,
    [bookId, stageByBook],
  );
  const globalItemKeys = useMemo<string[]>(
    () => (bookId ? stageByBook[bookId]?.globalItemKeys : undefined) ?? [],
    [bookId, stageByBook],
  );
  const itemStageNotes = useMemo<Record<string, Record<string, string>>>(
    () => (bookId ? stageByBook[bookId]?.itemStageNotes : undefined) ?? {},
    [bookId, stageByBook],
  );
  const stageChapterIds = useMemo<Record<string, string[]>>(
    () => (bookId ? stageByBook[bookId]?.stageChapterIds : undefined) ?? {},
    [bookId, stageByBook],
  );

  // 合并规范 itemStages 与历史遗留 nodeStages，确保设定集与白板完全同步
  const unifiedItemStageMap = useMemo<Record<string, string[]>>(() => {
    const result: Record<string, string[]> = {};
    if (!bookId) return result;
    const entry = stageByBook[bookId];
    if (!entry) return result;

    if (entry.itemStages) {
      for (const [k, v] of Object.entries(entry.itemStages)) {
        result[k] = [...v];
      }
    }
    if (entry.nodeStages) {
      for (const bn of boardNodes) {
        const legacy = entry.nodeStages[bn.id];
        if (!legacy || legacy.length === 0) continue;
        const itemKey = makeStageItemKey(bn.refType, bn.refId);
        const existing = result[itemKey] ?? [];
        const merged = new Set([...existing, ...legacy]);
        result[itemKey] = Array.from(merged);
      }
    }
    return result;
  }, [bookId, stageByBook, boardNodes]);

  const bookMeta = bookId ? codexMetaByBook[bookId] : undefined;
  const bookCategories = bookMeta?.categories ?? DEFAULT_CODEX_CATEGORIES;
  const entityImageMap = bookMeta?.entityImageMap ?? {};
  const itemIconMap = bookMeta?.itemIconMap ?? {};
  const globalKeySet = useMemo(() => new Set(globalItemKeys), [globalItemKeys]);

  const dynamicCategoryTabs = useMemo(
    () => [
      {
        id: 'all',
        label: '全部档案',
        color: 'var(--text-primary)',
        bg: 'var(--bg-subtle)',
      },
      {
        id: 'stage',
        label: '阶段',
        color: 'var(--color-stage)',
        bg: 'var(--color-stage-bg)',
      },
      ...bookCategories.map((c) => ({
        id: c.id,
        label: c.label,
        color: COLOR_TOKEN_STYLES[c.colorToken].color,
        bg: COLOR_TOKEN_STYLES[c.colorToken].bg,
      })),
      {
        id: 'foreshadow',
        label: '伏笔',
        color: 'var(--color-fs)',
        bg: 'var(--color-fs-bg)',
      },
    ],
    [bookCategories],
  );

  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [stageFilterModalOpen, setStageFilterModalOpen] = useState(false);
  const [stageAssignTarget, setStageAssignTarget] = useState<{
    itemKey: string;
    title: string;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [selected, setSelected] = useState<SelectedItem>(() =>
    entities[0]
      ? { kind: 'entity', id: entities[0].id }
      : foreshadowings[0]
        ? { kind: 'foreshadow', id: foreshadowings[0].id }
        : bookStages[0]
          ? { kind: 'stage', id: bookStages[0].id }
          : null,
  );

  // 分栏精编：实体详情状态
  const [entName, setEntName] = useState('');
  const [entAliases, setEntAliases] = useState('');
  const [entSummary, setEntSummary] = useState('');
  const [entTags, setEntTags] = useState('');
  const [entDetails, setEntDetails] = useState('');
  const entDetailsTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [codexWikiState, setCodexWikiState] = useState<{
    rangeStart: number;
    rangeEnd: number;
    query: string;
    items: WikiLinkCandidate[];
    selectedIndex: number;
  } | null>(null);

  const evaluateCodexWikiTrigger = (value: string, caret: number) => {
    const before = value.slice(Math.max(0, caret - 32), caret);
    const match = before.match(/\[\[([^\[\]\n]{0,24})$/);
    if (!match) {
      setCodexWikiState(null);
      return;
    }
    const query = match[1] ?? '';
    const rangeStart = caret - (2 + query.length);
    const items = buildWikiLinkCandidates(
      entities,
      chapters,
      foreshadowings,
      query,
      8,
    );
    setCodexWikiState((prev) => ({
      rangeStart,
      rangeEnd: caret,
      query,
      items,
      selectedIndex:
        prev && prev.selectedIndex < items.length ? prev.selectedIndex : 0,
    }));
  };

  const insertCodexWikiCandidate = (item: WikiLinkCandidate) => {
    if (!codexWikiState) return;
    const before = entDetails.slice(0, codexWikiState.rangeStart);
    const after = entDetails.slice(codexWikiState.rangeEnd);
    const token = `[[${item.label}]]`;
    const nextVal = `${before}${token}${after}`;
    const nextCaret = before.length + token.length;
    setEntDetails(nextVal);
    setCodexWikiState(null);
    requestAnimationFrame(() => {
      const ta = entDetailsTextareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  // 解析当前设定详情中的 [[词条]] 双向引用，生成可点击跳转徽章
  const inlineCodexWikiLinks = useMemo(() => {
    const terms = extractRawWikiLinkTerms(`${entSummary}\n${entDetails}`);
    const seen = new Set<string>();
    const out: Array<{ term: string; resolved: WikiLinkCandidate | null }> = [];
    for (const term of terms) {
      const k = term.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({
        term,
        resolved: resolveWikiLinkTerm(term, entities, chapters, foreshadowings),
      });
    }
    return out;
  }, [entSummary, entDetails, entities, chapters, foreshadowings]);

  // 分栏精编：伏笔详情状态
  const [fsTitle, setFsTitle] = useState('');
  const [fsExcerpt, setFsExcerpt] = useState('');
  const [fsNote, setFsNote] = useState('');

  // 分栏精编：阶段详情状态
  const [stName, setStName] = useState('');
  const [stSummary, setStSummary] = useState('');
  const [stNote, setStNote] = useState('');

  const handleSwitchViewMode = (
    mode: 'split' | 'organizer' | 'tierlist' | 'graph',
  ) => {
    setCodexViewMode(mode);
  };

  // 响应正文 [[词条]] 点击跳转或图谱节点跳转请求
  useEffect(() => {
    if (!pendingCodexTarget) return;
    setCategory('all');
    setStageFilter('all');
    setQuery('');
    setSelected({
      kind: pendingCodexTarget.kind,
      id: pendingCodexTarget.id,
    });
    setMobileShowDetail(true);
    clearPendingCodexTarget();
  }, [pendingCodexTarget, setCategory, clearPendingCodexTarget]);

  const allWikiReferences = useMemo(
    () => collectBookWikiReferences(chapters, entities, foreshadowings),
    [chapters, entities, foreshadowings],
  );

  // 计算每个阶段包含的要素数量 + 未归属阶段数量
  const stageStats = useMemo(() => {
    const byStageId = new Map<string, number>();
    for (const st of bookStages) {
      byStageId.set(st.id, 0);
    }
    let unassignedCount = 0;

    const inspectKey = (itemKey: string) => {
      const assigned = (unifiedItemStageMap[itemKey] ?? []).filter((sid) =>
        byStageId.has(sid),
      );
      if (assigned.length === 0) {
        unassignedCount += 1;
      } else {
        for (const sid of assigned) {
          byStageId.set(sid, (byStageId.get(sid) ?? 0) + 1);
        }
      }
    };

    for (const ent of entities) {
      inspectKey(makeStageItemKey('entity', ent.id));
    }
    for (const fs of foreshadowings) {
      inspectKey(makeStageItemKey('foreshadowing', fs.id));
    }

    return { byStageId, unassignedCount };
  }, [bookStages, entities, foreshadowings, unifiedItemStageMap]);

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows: Array<
      | { type: 'stage'; item: StoryStage }
      | { type: 'entity'; item: Entity }
      | { type: 'foreshadow'; item: Foreshadowing }
    > = [];

    const validStageIds = new Set(bookStages.map((s) => s.id));
    const matchesStageFilter = (itemKey: string): boolean => {
      if (stageFilter === 'all') return true;
      const assigned = (unifiedItemStageMap[itemKey] ?? []).filter((sid) =>
        validStageIds.has(sid),
      );
      if (stageFilter === 'unassigned') return assigned.length === 0;
      return assigned.includes(stageFilter);
    };

    // 1. 阶段要素
    if (category === 'all' || category === 'stage') {
      for (const st of bookStages) {
        if (stageFilter === 'unassigned') continue;
        if (stageFilter !== 'all' && st.id !== stageFilter) continue;
        if (
          q &&
          !st.name.toLowerCase().includes(q) &&
          !(st.summary ?? '').toLowerCase().includes(q) &&
          !(st.note ?? '').toLowerCase().includes(q)
        ) {
          continue;
        }
        rows.push({ type: 'stage', item: st });
      }
    }

    // 2. 实体要素（内置 + 自定义分类全支持）
    if (category !== 'foreshadow' && category !== 'stage') {
      for (const ent of entities) {
        const resolvedCat = resolveEntityCategory(bookMeta, ent);
        if (category !== 'all' && resolvedCat.id !== category) continue;
        if (!matchesStageFilter(makeStageItemKey('entity', ent.id))) continue;
        if (
          q &&
          !ent.name.toLowerCase().includes(q) &&
          !ent.summary.toLowerCase().includes(q) &&
          !ent.detailsMd.toLowerCase().includes(q) &&
          !ent.aliases.some((a) => a.toLowerCase().includes(q)) &&
          !ent.tags.some((t) => t.toLowerCase().includes(q))
        ) {
          continue;
        }
        rows.push({ type: 'entity', item: ent });
      }
    }

    // 3. 伏笔要素
    if (category === 'all' || category === 'foreshadow') {
      for (const fs of foreshadowings) {
        if (!matchesStageFilter(makeStageItemKey('foreshadowing', fs.id))) {
          continue;
        }
        if (
          q &&
          !fs.title.toLowerCase().includes(q) &&
          !fs.excerpt.toLowerCase().includes(q) &&
          !fs.note.toLowerCase().includes(q)
        ) {
          continue;
        }
        rows.push({ type: 'foreshadow', item: fs });
      }
    }

    return rows;
  }, [
    bookStages,
    entities,
    foreshadowings,
    category,
    stageFilter,
    query,
    unifiedItemStageMap,
  ]);

  const selectedStage =
    selected?.kind === 'stage'
      ? bookStages.find((s) => s.id === selected.id) ?? null
      : null;

  const selectedEntity =
    selected?.kind === 'entity'
      ? entities.find((e) => e.id === selected.id) ?? null
      : null;

  const selectedForeshadow =
    selected?.kind === 'foreshadow'
      ? foreshadowings.find((f) => f.id === selected.id) ?? null
      : null;

  useEffect(() => {
    if (selectedStage) {
      setStName(selectedStage.name);
      setStSummary(selectedStage.summary ?? '');
      setStNote(selectedStage.note ?? '');
    } else if (selectedEntity) {
      setEntName(selectedEntity.name);
      setEntAliases(selectedEntity.aliases.join('、'));
      setEntSummary(selectedEntity.summary);
      setEntTags(selectedEntity.tags.join('、'));
      setEntDetails(selectedEntity.detailsMd);
    } else if (selectedForeshadow) {
      setFsTitle(selectedForeshadow.title);
      setFsExcerpt(selectedForeshadow.excerpt);
      setFsNote(selectedForeshadow.note);
    }
  }, [selectedStage, selectedEntity, selectedForeshadow]);

  const appearances = useMemo(() => {
    if (!selectedEntity) return [];
    const terms = [selectedEntity.name, ...selectedEntity.aliases]
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    if (terms.length === 0) return [];

    return chapters.filter((ch) => {
      const plain = extractPlainTextFromTipTap(ch.contentJson);
      return terms.some((t) => plain.includes(t));
    });
  }, [selectedEntity, chapters]);

  const handleToggleItemStage = (itemKey: string, stageId: string) => {
    if (!bookId) return;
    toggleItemInStage(bookId, itemKey, stageId);
  };

  const handleCreateQuick = async (
    kind: 'stage' | EntityKind | 'foreshadow',
  ) => {
    if (kind === 'stage') {
      if (!bookId) return;
      const created = addStage(
        bookId,
        `阶段 ${bookStages.length + 1} · 新阶段`,
        '',
        '',
      );
      setSelected({ kind: 'stage', id: created.id });
      setMobileShowDetail(true);
      setStageFilter('all');
      if (category !== 'all' && category !== 'stage') {
        setCategory('stage');
      }
      showToast(`已新建阶段要素「${created.name}」`);
      return;
    }

    const activeStageId =
      stageFilter !== 'all' && stageFilter !== 'unassigned'
        ? stageFilter
        : null;

    if (kind === 'foreshadow') {
      const created = await createForeshadowing({
        title: '新伏笔线索',
        excerpt: '在此填入正文线索摘录…',
        plantedChapterId: activeChapterId,
      });
      if (created) {
        if (bookId && activeStageId) {
          toggleItemInStage(
            bookId,
            makeStageItemKey('foreshadowing', created.id),
            activeStageId,
          );
        }
        setSelected({ kind: 'foreshadow', id: created.id });
        setMobileShowDetail(true);
        if (category !== 'all' && category !== 'foreshadow') {
          setCategory('foreshadow');
        }
        showToast(
          activeStageId
            ? '已新建伏笔并自动归入当前阶段'
            : '已新建伏笔档案',
        );
      }
      return;
    }

    const label =
      kind === 'character' ? '新角色' : kind === 'location' ? '新地点' : '新设定';
    const created = await createEntity({
      kind,
      name: label,
      summary: '',
      detailsMd: '',
    });
    if (created) {
      if (bookId && activeStageId) {
        toggleItemInStage(
          bookId,
          makeStageItemKey('entity', created.id),
          activeStageId,
        );
      }
      setSelected({ kind: 'entity', id: created.id });
      setMobileShowDetail(true);
      if (category !== 'all' && category !== kind) {
        setCategory(kind);
      }
      showToast(
        activeStageId
          ? `已新建${label}并自动归入当前阶段`
          : `已新建${label}档案`,
      );
    }
  };

  const saveStageNow = useCallback(() => {
    if (!bookId || !selectedStage || !stName.trim()) return false;
    updateStage(bookId, selectedStage.id, {
      name: stName.trim(),
      summary: stSummary.trim(),
      note: stNote.trim(),
    });
    showToast(`已保存阶段「${stName.trim()}」`);
    return true;
  }, [bookId, selectedStage, stName, stSummary, stNote, updateStage, showToast]);

  const saveEntityNow = useCallback(async () => {
    if (!selectedEntity || !entName.trim()) return false;
    await updateEntity(selectedEntity.id, {
      name: entName.trim(),
      aliases: entAliases
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean),
      summary: entSummary.trim(),
      tags: entTags
        .split(/[,，、]/)
        .map((s) => s.trim())
        .filter(Boolean),
      detailsMd: entDetails.trim(),
    });
    showToast(`已保存档案「${entName.trim()}」`);
    return true;
  }, [
    selectedEntity,
    entName,
    entAliases,
    entSummary,
    entTags,
    entDetails,
    updateEntity,
    showToast,
  ]);

  const saveForeshadowNow = useCallback(async () => {
    if (!selectedForeshadow || !fsTitle.trim()) return false;
    await updateForeshadowing(selectedForeshadow.id, {
      title: fsTitle.trim(),
      excerpt: fsExcerpt.trim(),
      note: fsNote.trim(),
    });
    showToast(`已保存伏笔「${fsTitle.trim()}」`);
    return true;
  }, [
    selectedForeshadow,
    fsTitle,
    fsExcerpt,
    fsNote,
    updateForeshadowing,
    showToast,
  ]);

  const handleSaveStage = (event: React.FormEvent) => {
    event.preventDefault();
    saveStageNow();
  };

  const handleSaveEntity = async (event: React.FormEvent) => {
    event.preventDefault();
    await saveEntityNow();
  };

  const handleSaveForeshadow = async (event: React.FormEvent) => {
    event.preventDefault();
    await saveForeshadowNow();
  };

  // 支持 Ctrl+S / Cmd+S 直接保存当前正在编辑的设定档案 / 伏笔 / 阶段
  useEffect(() => {
    if (viewMode !== 'split' || !selected) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (selected.kind === 'entity') {
        void saveEntityNow();
      } else if (selected.kind === 'foreshadow') {
        void saveForeshadowNow();
      } else if (selected.kind === 'stage') {
        saveStageNow();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [viewMode, selected, saveEntityNow, saveForeshadowNow, saveStageNow]);

  const handleDeleteStageWithToast = (
    stage: StoryStage,
    event?: React.MouseEvent,
  ) => {
    if (!bookId || bookStages.length <= 1) {
      showToast('至少保留一个剧情阶段');
      return;
    }
    triggerTrashFly(
      event ? { x: event.clientX, y: event.clientY } : null,
      stage.name,
    );
    removeStage(bookId, stage.id);
    void refreshTrash();
    if (selected?.kind === 'stage' && selected.id === stage.id) {
      setSelected(null);
    }
    if (stageFilter === stage.id) {
      setStageFilter('all');
    }
    showToast(`已将阶段「${stage.name}」移入回收站，可随时无损还原`);
  };

  const handleDeleteEntityWithToast = (
    ent: Entity,
    event?: React.MouseEvent,
  ) => {
    triggerTrashFly(
      event ? { x: event.clientX, y: event.clientY } : null,
      ent.name,
    );
    void deleteEntity(ent.id);
    if (selected?.kind === 'entity' && selected.id === ent.id) {
      setSelected(null);
    }
    showToast(`已将档案「${ent.name}」移入回收站，可随时还原`);
  };

  const handleDeleteForeshadowWithToast = (
    fs: Foreshadowing,
    event?: React.MouseEvent,
  ) => {
    triggerTrashFly(
      event ? { x: event.clientX, y: event.clientY } : null,
      fs.title,
    );
    void deleteForeshadowing(fs.id);
    if (selected?.kind === 'foreshadow' && selected.id === fs.id) {
      setSelected(null);
    }
    showToast(`已将伏笔「${fs.title}」移入回收站，可随时还原`);
  };

  const handleJumpChapter = async (chapterId: string) => {
    if (!(await onBeforeSwitchChapter())) return;
    setActiveChapter(chapterId);
    setActiveMode('write');
  };

  const kindVisual = (kind: EntityKind) =>
    kind === 'character'
      ? {
          label: '角色',
          color: 'var(--color-char)',
          bg: 'var(--color-char-bg)',
          Icon: User,
        }
      : kind === 'location'
        ? {
            label: '地点',
            color: 'var(--color-loc)',
            bg: 'var(--color-loc-bg)',
            Icon: MapPin,
          }
        : {
            label: '设定',
            color: 'var(--color-lore)',
            bg: 'var(--color-lore-bg)',
            Icon: BookOpen,
          };

  const activeStageFilterLabel = useMemo(() => {
    if (stageFilter === 'all') return '全部阶段';
    if (stageFilter === 'unassigned') return '未归属阶段';
    return bookStages.find((s) => s.id === stageFilter)?.name ?? '全部阶段';
  }, [stageFilter, bookStages]);

  const handleCreateCustomEntity = async (catId: string, catLabel: string) => {
    const baseKind: EntityKind =
      catId === 'character' || catId === 'location' || catId === 'lore'
        ? catId
        : 'lore';
    const created = await createEntity({
      kind: baseKind,
      name: `新${catLabel}`,
      summary: '',
    });
    if (created) {
      if (bookId) {
        setEntityCategory(bookId, created.id, catId);
      }
      setSelected({ kind: 'entity', id: created.id });
      setMobileShowDetail(true);
      showToast(`已新建「${catLabel}」词条`);
    }
  };

  const handleUploadEntityImage = async (
    event: React.ChangeEvent<HTMLInputElement>,
    entityId: string,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !bookId) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setEntityImage(bookId, entityId, dataUrl);
      showToast('已更新设定配图（同步至白板与排行榜）');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '上传图片失败');
    }
  };

  if (viewMode === 'graph') {
    return (
      <CodexGraphView
        onJumpToChapter={(chapterId) => {
          void handleJumpChapter(chapterId);
        }}
        onInspectCodexItem={(kind, id) => {
          setCategory('all');
          setStageFilter('all');
          setQuery('');
          setSelected({ kind, id });
          setMobileShowDetail(true);
          handleSwitchViewMode('split');
        }}
      />
    );
  }

  if (viewMode === 'tierlist') {
    return (
      <CodexTierListView
        bookId={bookId ?? 'default'}
        entities={entities}
        onInspectEntity={(entityId) => {
          setSelected({ kind: 'entity', id: entityId });
          handleSwitchViewMode('split');
        }}
      />
    );
  }

  if (viewMode === 'organizer') {
    return (
      <main className="paper-grain flex flex-1 overflow-hidden px-4 py-6 sm:px-7">
        <div className="mx-auto flex min-h-0 w-full max-w-[1260px] flex-1 flex-col gap-4 overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-end justify-between gap-4">
            <div>
              <h2
                className="font-serif-literary m-0 text-[22px] font-semibold tracking-[0.02em]"
                style={{ color: 'var(--text-primary)' }}
              >
                阶段整理台
              </h2>
              <p
                className="mt-1 mb-0 text-[13px]"
                style={{ color: 'var(--text-muted)' }}
              >
                参考拾光整理台：从左侧待整理区拖拽角色、地点、设定与伏笔放入右侧阶段文件夹，与白板和大纲实时同步。
              </p>
            </div>
          </div>

          <StageOrganizerDesk
            stages={bookStages}
            chapters={chapters}
            entities={entities}
            foreshadowings={foreshadowings}
            itemStageMap={unifiedItemStageMap}
            globalItemKeys={globalItemKeys}
            itemStageNotes={itemStageNotes}
            stageChapterIds={stageChapterIds}
            onAddStage={() => void handleCreateQuick('stage')}
            onUpdateStage={(stageId, patch) => {
              if (!bookId) return;
              updateStage(bookId, stageId, patch);
            }}
            onReorderStages={(orderedIds) => {
              if (!bookId) return;
              reorderStages(bookId, orderedIds);
            }}
            onDeleteStage={handleDeleteStageWithToast}
            onMoveItemBetweenStages={(itemKey, fromStageId, toStageId) => {
              if (!bookId) return;
              moveItemBetweenStages(bookId, itemKey, fromStageId, toStageId);
            }}
            onToggleItemInStage={handleToggleItemStage}
            onToggleGlobalItem={(itemKey) => {
              if (!bookId) return;
              toggleGlobalItem(bookId, itemKey);
            }}
            onSetItemStageNote={(itemKey, stageId, note) => {
              if (!bookId) return;
              setItemStageNote(bookId, itemKey, stageId, note);
            }}
            onToggleChapterInStage={(stageId, chapterId) => {
              if (!bookId) return;
              toggleChapterInStage(bookId, stageId, chapterId);
            }}
            onSetStageChapters={(stageId, chapterIds) => {
              if (!bookId) return;
              setStageChapters(bookId, stageId, chapterIds);
            }}
            onJumpToChapter={(chapterId) => {
              void handleJumpChapter(chapterId);
            }}
            onInspectItem={(refType, id) => {
              setSelected(
                refType === 'entity'
                  ? { kind: 'entity', id }
                  : { kind: 'foreshadow', id },
              );
              handleSwitchViewMode('split');
            }}
          />
        </div>
      </main>
    );
  }


  return (
    <main className="paper-grain flex flex-1 overflow-hidden">
      <div className="mx-auto flex min-h-0 w-full max-w-[1160px] flex-1 flex-col gap-4 overflow-hidden px-3 py-3 sm:px-7 sm:py-6 md:flex-row">
        {/* 左侧：分类筛选 + 阶段筛选 + 独立滚轮档案列表（手机端进入详情时自动隐藏） */}
        <section
          className={`min-h-0 w-full shrink-0 flex-col overflow-hidden rounded-[22px] md:flex md:w-[368px] ${
            mobileShowDetail ? 'hidden' : 'flex flex-1 md:flex-none'
          }`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div
            className="flex shrink-0 flex-col gap-2.5 p-3.5"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                className="font-serif-literary m-0 text-[17px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                世界观设定集
              </h2>
              <span
                className="hidden text-[11px] md:inline"
                style={{ color: 'var(--text-muted)' }}
              >
                左侧边栏可切视图与管理分类
              </span>
            </div>

            {/* 搜索框 */}
            <div
              className="flex items-center gap-2 rounded-[10px] px-3 py-1.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Search
                className="h-3.5 w-3.5"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="检索阶段、名称、别名、标签…"
                className="w-full bg-transparent text-[12px] outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            {/* 分类胶囊（自动包含用户自定义分类与改名） */}
            <div className="flex flex-wrap gap-1.5">
              {dynamicCategoryTabs.map((tab) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-all"
                    style={{
                      backgroundColor: active ? 'var(--text-primary)' : tab.bg,
                      color: active ? 'var(--bg-surface)' : tab.color,
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* 阶段筛选弹窗入口（阶段再多也不拥挤） */}
            <button
              type="button"
              onClick={() => setStageFilterModalOpen(true)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor:
                  stageFilter === 'all'
                    ? 'var(--bg-base)'
                    : 'var(--color-stage-bg)',
                border: `1px solid ${
                  stageFilter === 'all'
                    ? 'var(--border-subtle)'
                    : 'var(--color-stage)'
                }`,
                color:
                  stageFilter === 'all'
                    ? 'var(--text-secondary)'
                    : 'var(--color-stage)',
              }}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Flag className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  阶段筛选：{activeStageFilterLabel}
                </span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
            </button>

            {/* 快捷新建按钮行（自动包含自定义分类如 +物品） */}
            <div className="flex flex-wrap gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => void handleCreateQuick('stage')}
                className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: 'var(--color-stage-bg)',
                  color: 'var(--color-stage)',
                }}
              >
                +阶段
              </button>
              {bookCategories.map((cat) => {
                const st = COLOR_TOKEN_STYLES[cat.colorToken];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => void handleCreateCustomEntity(cat.id, cat.label)}
                    className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                    style={{ backgroundColor: st.bg, color: st.color }}
                  >
                    +{cat.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => void handleCreateQuick('foreshadow')}
                className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: 'var(--color-fs-bg)',
                  color: 'var(--color-fs)',
                }}
              >
                +伏笔
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAiModalOpen(true, 'naming')}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-3 py-1.5 text-[11.5px] font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: 'var(--color-lore-bg)',
                color: 'var(--color-lore)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI 起名工坊（角色 · 地点 · 设定一键入库）</span>
            </button>
          </div>

          {/* 独立滚轮档案列表（参考图1圆角卡片 + 左侧圆形图标徽章，点击徽章可换图标/Emoji） */}
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
            {filteredList.length === 0 ? (
              <div
                className="py-12 text-center text-[12px]"
                style={{ color: 'var(--text-muted)' }}
              >
                暂无匹配档案，点击上方快捷新建
              </div>
            ) : (
              filteredList.map((entry) => {
                if (entry.type === 'stage') {
                  const st = entry.item;
                  const isSel =
                    selected?.kind === 'stage' && selected.id === st.id;
                  const memberCount = stageStats.byStageId.get(st.id) ?? 0;
                  const iconKey = `stage:${st.id}`;
                  const customIcon = itemIconMap[iconKey];
                  return (
                    <motion.div
                      key={`st-${st.id}`}
                      layout
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setSelected({ kind: 'stage', id: st.id });
                        setMobileShowDetail(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelected({ kind: 'stage', id: st.id });
                        }
                      }}
                      className="group flex w-full shrink-0 cursor-pointer items-center gap-3 rounded-[14px] px-3.5 py-2.5 text-left transition-all hover:bg-[var(--bg-subtle)]"
                      style={{
                        backgroundColor: isSel
                          ? 'var(--bg-subtle)'
                          : 'var(--bg-base)',
                        border: `1px solid ${
                          isSel
                            ? 'var(--color-stage)'
                            : 'var(--border-subtle)'
                        }`,
                        boxShadow: isSel ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCustomIconDraft(customIcon ?? '');
                          setIconPickerTarget({ itemKey: iconKey, label: st.name });
                        }}
                        title="点击自定义图标或 Emoji"
                        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[16px] transition-transform hover:scale-108"
                        style={{
                          backgroundColor: 'var(--color-stage-bg)',
                          color: 'var(--color-stage)',
                        }}
                      >
                        {customIcon ? (
                          <span>{customIcon}</span>
                        ) : (
                          <Flag className="h-4 w-4" strokeWidth={1.85} />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div
                          className="font-serif-literary truncate text-[14px] font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {st.name}
                        </div>
                        <div
                          className="mt-0.5 truncate text-[11.5px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {st.summary || st.note || '点击编辑阶段规划与收录要素…'}
                        </div>
                      </div>

                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium tabular-nums"
                        style={{
                          backgroundColor: 'var(--color-stage-bg)',
                          color: 'var(--color-stage)',
                        }}
                      >
                        {memberCount}
                      </span>
                    </motion.div>
                  );
                }

                if (entry.type === 'entity') {
                  const ent = entry.item;
                  const resolvedCat = resolveEntityCategory(bookMeta, ent);
                  const catStyle = COLOR_TOKEN_STYLES[resolvedCat.colorToken];
                  const isSel =
                    selected?.kind === 'entity' && selected.id === ent.id;
                  const iconKey = `entity:${ent.id}`;
                  const customIcon = itemIconMap[iconKey] ?? resolvedCat.icon;
                  const imgUrl = entityImageMap[ent.id];
                  const isGlobal = globalKeySet.has(
                    makeStageItemKey('entity', ent.id),
                  );
                  const DefaultIcon =
                    ent.kind === 'character'
                      ? User
                      : ent.kind === 'location'
                        ? MapPin
                        : BookOpen;

                  return (
                    <motion.div
                      key={`ent-${ent.id}`}
                      layout
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setSelected({ kind: 'entity', id: ent.id });
                        setMobileShowDetail(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelected({ kind: 'entity', id: ent.id });
                        }
                      }}
                      className="group flex w-full shrink-0 cursor-pointer items-center gap-3 rounded-[14px] px-3.5 py-2.5 text-left transition-all hover:bg-[var(--bg-subtle)]"
                      style={{
                        backgroundColor: isSel
                          ? 'var(--bg-subtle)'
                          : 'var(--bg-base)',
                        border: `1px solid ${
                          isSel ? catStyle.color : 'var(--border-subtle)'
                        }`,
                        boxShadow: isSel ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCustomIconDraft(itemIconMap[iconKey] ?? '');
                          setIconPickerTarget({ itemKey: iconKey, label: ent.name });
                        }}
                        title="点击自定义图标或 Emoji"
                        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full text-[16px] transition-transform hover:scale-108"
                        style={{
                          backgroundColor: catStyle.bg,
                          color: catStyle.color,
                        }}
                      >
                        {customIcon ? (
                          <span>{customIcon}</span>
                        ) : imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={ent.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <DefaultIcon className="h-4 w-4" strokeWidth={1.85} />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div
                          className="font-serif-literary truncate text-[14px] font-semibold"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {ent.name}
                        </div>
                        <div
                          className="mt-0.5 truncate text-[11.5px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {ent.summary || ent.detailsMd || resolvedCat.label}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isGlobal ? (
                          <span
                            title="全局贯穿要素"
                            className="inline-flex items-center justify-center"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </span>
                        ) : (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                            style={{
                              backgroundColor: catStyle.bg,
                              color: catStyle.color,
                            }}
                          >
                            {resolvedCat.label}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  );
                }

                const fs = entry.item;
                const st = FS_STATUS_META[fs.status];
                const isSel =
                  selected?.kind === 'foreshadow' && selected.id === fs.id;
                const iconKey = `foreshadow:${fs.id}`;
                const customIcon = itemIconMap[iconKey];
                const isGlobal = globalKeySet.has(
                  makeStageItemKey('foreshadowing', fs.id),
                );
                return (
                  <motion.div
                    key={`fs-${fs.id}`}
                    layout
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelected({ kind: 'foreshadow', id: fs.id });
                      setMobileShowDetail(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelected({ kind: 'foreshadow', id: fs.id });
                      }
                    }}
                    className="group flex w-full shrink-0 cursor-pointer items-center gap-3 rounded-[14px] px-3.5 py-2.5 text-left transition-all hover:bg-[var(--bg-subtle)]"
                    style={{
                      backgroundColor: isSel
                        ? 'var(--bg-subtle)'
                        : 'var(--bg-base)',
                      border: `1px solid ${
                        isSel ? st.color : 'var(--border-subtle)'
                      }`,
                      boxShadow: isSel ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCustomIconDraft(customIcon ?? '');
                        setIconPickerTarget({ itemKey: iconKey, label: fs.title });
                      }}
                      title="点击自定义图标或 Emoji"
                      className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[16px] transition-transform hover:scale-108"
                      style={{
                        backgroundColor: st.bg,
                        color: st.color,
                      }}
                    >
                      {customIcon ? (
                        <span>{customIcon}</span>
                      ) : (
                        <Sparkles className="h-4 w-4" strokeWidth={1.85} />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div
                        className="font-serif-literary truncate text-[14px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {fs.title}
                      </div>
                      <div
                        className="mt-0.5 truncate text-[11.5px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {fs.excerpt}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isGlobal ? (
                        <span
                          title="全局贯穿伏笔"
                          className="inline-flex items-center justify-center"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Globe className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </span>
                      ) : (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                          style={{ backgroundColor: st.bg, color: st.color }}
                        >
                          {st.label}
                        </span>
                      )}
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
        </section>

        {/* 右侧：完整档案详情编辑台（手机端单栏全屏展示 + 顶部返回列表按钮） */}
        <section
          className={`min-h-0 flex-1 flex-col overflow-y-auto rounded-[22px] p-4 sm:p-6 md:flex ${
            mobileShowDetail ? 'flex' : 'hidden'
          }`}
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div className="mb-3 flex items-center md:hidden">
            <button
              type="button"
              onClick={() => setMobileShowDetail(false)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回档案列表
            </button>
          </div>
          {selectedStage ? (
            <form onSubmit={handleSaveStage} className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold"
                  style={{
                    backgroundColor: 'var(--color-stage-bg)',
                    color: 'var(--color-stage)',
                  }}
                >
                  <Flag className="h-3.5 w-3.5" />
                  剧情阶段要素
                </span>
                <div className="flex items-center gap-2">
                  {bookStages.length > 1 ? (
                    <button
                      type="button"
                      onClick={(e) =>
                        handleDeleteStageWithToast(selectedStage, e)
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[12px]"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-color)',
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除阶段
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    title="保存阶段修改 (Ctrl+S)"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-4 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <Check className="h-3.5 w-3.5" />
                    保存阶段
                    <span className="ml-0.5 text-[10px] opacity-65">Ctrl+S</span>
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={stName}
                onChange={(e) => setStName(e.target.value)}
                placeholder="阶段名称…"
                className="font-serif-literary w-full bg-transparent text-[24px] font-semibold outline-none"
                style={{ color: 'var(--text-primary)' }}
              />

              <label className="flex flex-col gap-1 text-[12px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  本阶段核心定位
                </span>
                <input
                  type="text"
                  value={stSummary}
                  onChange={(e) => setStSummary(e.target.value)}
                  placeholder="如：主角入局与旧案浮出水面"
                  className="rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              <label className="flex flex-col gap-1 text-[12px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  阶段详细规划与剧情笔记
                </span>
                <textarea
                  rows={6}
                  value={stNote}
                  onChange={(e) => setStNote(e.target.value)}
                  placeholder="梳理该阶段的核心冲突、人物立场演变与关键转折…"
                  className="font-serif-literary w-full resize-y rounded-[12px] p-3.5 text-[14px] leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              {/* 本阶段收录要素管理 */}
              <div
                className="rounded-[16px] p-4"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  className="mb-2.5 text-[12px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  勾选归入「{selectedStage.name}」的角色、地点、设定与伏笔（与白板实时同步）
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {entities.map((ent) => {
                    const itemKey = makeStageItemKey('entity', ent.id);
                    const checked = (
                      unifiedItemStageMap[itemKey] ?? []
                    ).includes(selectedStage.id);
                    const vis = kindVisual(ent.kind);
                    return (
                      <button
                        key={itemKey}
                        type="button"
                        onClick={() =>
                          handleToggleItemStage(itemKey, selectedStage.id)
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition-all"
                        style={{
                          backgroundColor: checked
                            ? vis.bg
                            : 'var(--bg-surface)',
                          color: checked ? vis.color : 'var(--text-secondary)',
                          border: `1px solid ${checked ? vis.color : 'var(--border-subtle)'}`,
                        }}
                      >
                        {checked ? <Check className="h-3 w-3" /> : null}
                        <span>{ent.name}</span>
                      </button>
                    );
                  })}
                  {foreshadowings.map((fs) => {
                    const itemKey = makeStageItemKey('foreshadowing', fs.id);
                    const checked = (
                      unifiedItemStageMap[itemKey] ?? []
                    ).includes(selectedStage.id);
                    return (
                      <button
                        key={itemKey}
                        type="button"
                        onClick={() =>
                          handleToggleItemStage(itemKey, selectedStage.id)
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium transition-all"
                        style={{
                          backgroundColor: checked
                            ? 'var(--color-fs-bg)'
                            : 'var(--bg-surface)',
                          color: checked
                            ? 'var(--color-fs)'
                            : 'var(--text-secondary)',
                          border: `1px solid ${checked ? 'var(--color-fs)' : 'var(--border-subtle)'}`,
                        }}
                      >
                        {checked ? <Check className="h-3 w-3" /> : null}
                        <span>✦ {fs.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </form>
          ) : selectedEntity ? (
            <form
              onSubmit={(e) => void handleSaveEntity(e)}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold"
                    style={{
                      backgroundColor:
                        COLOR_TOKEN_STYLES[
                          resolveEntityCategory(bookMeta, selectedEntity)
                            .colorToken
                        ].bg,
                      color:
                        COLOR_TOKEN_STYLES[
                          resolveEntityCategory(bookMeta, selectedEntity)
                            .colorToken
                        ].color,
                    }}
                  >
                    {itemIconMap[`entity:${selectedEntity.id}`] ? (
                      <span>{itemIconMap[`entity:${selectedEntity.id}`]}</span>
                    ) : null}
                    {resolveEntityCategory(bookMeta, selectedEntity).label}档案
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const k = `entity:${selectedEntity.id}`;
                      setCustomIconDraft(itemIconMap[k] ?? '');
                      setIconPickerTarget({
                        itemKey: k,
                        label: selectedEntity.name,
                      });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Smile className="h-3.5 w-3.5" />
                    更换图标 / Emoji
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) =>
                      handleDeleteEntityWithToast(selectedEntity, e)
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      color: 'var(--danger-color)',
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除
                  </button>
                  <button
                    type="submit"
                    title="保存设定档案 (Ctrl+S)"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-4 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <Check className="h-3.5 w-3.5" />
                    保存档案
                    <span className="ml-0.5 text-[10px] opacity-65">Ctrl+S</span>
                  </button>
                </div>
              </div>

              {/* 设定封面配图 + 名称 + 所属分类选择 */}
              <div className="flex flex-wrap items-start gap-4">
                <div className="relative shrink-0">
                  {entityImageMap[selectedEntity.id] ? (
                    <div
                      className="group relative h-[92px] w-[92px] overflow-hidden rounded-[16px]"
                      style={{ border: '1px solid var(--border-strong)' }}
                    >
                      <img
                        src={entityImageMap[selectedEntity.id]}
                        alt={selectedEntity.name}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 flex items-center justify-center gap-1 bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => entityImageInputRef.current?.click()}
                          title="更换配图"
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <ImagePlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            bookId && setEntityImage(bookId, selectedEntity.id, null)
                          }
                          title="移除配图"
                          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--danger-color)',
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => entityImageInputRef.current?.click()}
                      className="flex h-[92px] w-[92px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[16px] text-[11px] transition-colors hover:bg-[var(--bg-subtle)]"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1.5px dashed var(--border-strong)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <ImagePlus className="h-4 w-4" />
                      <span>上传配图</span>
                    </button>
                  )}
                  <input
                    ref={entityImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      void handleUploadEntityImage(e, selectedEntity.id)
                    }
                    className="hidden"
                  />
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <input
                    type="text"
                    value={entName}
                    onChange={(e) => setEntName(e.target.value)}
                    placeholder="档案名称…"
                    className="font-serif-literary w-full bg-transparent text-[24px] font-semibold outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />

                  {/* 分类归属切换（支持自定义分类如物品/功法等） */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      分类：
                    </span>
                    {bookCategories.map((cat) => {
                      const currentCat = resolveEntityCategory(
                        bookMeta,
                        selectedEntity,
                      );
                      const active = currentCat.id === cat.id;
                      const st = COLOR_TOKEN_STYLES[cat.colorToken];
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            if (!bookId) return;
                            setEntityCategory(bookId, selectedEntity.id, cat.id);
                          }}
                          className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                          style={{
                            backgroundColor: active ? st.color : st.bg,
                            color: active ? 'var(--bg-surface)' : st.color,
                          }}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 所属剧情阶段（弹窗多选，避免阶段过多撑爆页面） */}
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const itemKey = makeStageItemKey('entity', selectedEntity.id);
                  const assignedIds = unifiedItemStageMap[itemKey] ?? [];
                  const assignedStages = bookStages.filter((s) =>
                    assignedIds.includes(s.id),
                  );
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setStageAssignTarget({
                            itemKey,
                            title: selectedEntity.name,
                          })
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors hover:opacity-85"
                        style={{
                          backgroundColor: 'var(--color-stage-bg)',
                          color: 'var(--color-stage)',
                          border: '1px solid var(--color-stage)',
                        }}
                      >
                        <Flag className="h-3 w-3" />
                        <span>
                          {assignedStages.length > 0
                            ? `所属阶段 (${assignedStages.length})`
                            : '+ 选择所属阶段'}
                        </span>
                      </button>
                      {assignedStages.slice(0, 4).map((st) => (
                        <span
                          key={st.id}
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {st.name}
                        </span>
                      ))}
                      {assignedStages.length > 4 ? (
                        <span
                          className="text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          +{assignedStages.length - 4}
                        </span>
                      ) : null}
                    </>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[12px]">
                  <span style={{ color: 'var(--text-muted)' }}>
                    一句话身份 / 定位
                  </span>
                  <input
                    type="text"
                    value={entSummary}
                    onChange={(e) => setEntSummary(e.target.value)}
                    placeholder="如：主角 · 听潮人"
                    className="rounded-[10px] px-3 py-2 text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>

                <label className="flex flex-col gap-1 text-[12px]">
                  <span style={{ color: 'var(--text-muted)' }}>
                    别名（顿号/逗号分隔，供正文自动标注与 @/# 联想）
                  </span>
                  <input
                    type="text"
                    value={entAliases}
                    onChange={(e) => setEntAliases(e.target.value)}
                    placeholder="如：听潮人、沈先生"
                    className="rounded-[10px] px-3 py-2 text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1 text-[12px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  标签（顿号/逗号分隔）
                </span>
                <input
                  type="text"
                  value={entTags}
                  onChange={(e) => setEntTags(e.target.value)}
                  placeholder="如：主角、听潮血脉、第一卷"
                  className="rounded-[10px] px-3 py-2 text-[13px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              <div className="relative flex flex-col gap-1 text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>
                    详细世界观档案（输入 [[ 可联想引用其他角色/地点/设定/章节并跳转）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const ta = entDetailsTextareaRef.current;
                      const pos = ta?.selectionStart ?? entDetails.length;
                      const next = `${entDetails.slice(0, pos)}[[${entDetails.slice(pos)}`;
                      setEntDetails(next);
                      const nextCaret = pos + 2;
                      evaluateCodexWikiTrigger(next, nextCaret);
                      requestAnimationFrame(() => {
                        if (ta) {
                          ta.focus();
                          ta.setSelectionRange(nextCaret, nextCaret);
                        }
                      });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium hover:opacity-85"
                    style={{
                      backgroundColor: 'var(--color-lore-bg)',
                      color: 'var(--color-lore)',
                    }}
                  >
                    <Link2 className="h-3 w-3" />
                    插入 [[引用]]
                  </button>
                </div>
                <textarea
                  ref={entDetailsTextareaRef}
                  rows={8}
                  value={entDetails}
                  onChange={(e) => {
                    setEntDetails(e.target.value);
                    evaluateCodexWikiTrigger(
                      e.target.value,
                      e.target.selectionStart,
                    );
                  }}
                  onClick={(e) =>
                    evaluateCodexWikiTrigger(
                      e.currentTarget.value,
                      e.currentTarget.selectionStart,
                    )
                  }
                  onKeyDown={(e) => {
                    if (!codexWikiState) return;
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setCodexWikiState(null);
                      return;
                    }
                    if (codexWikiState.items.length === 0) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setCodexWikiState((prev) =>
                        prev
                          ? {
                              ...prev,
                              selectedIndex:
                                (prev.selectedIndex + 1) % prev.items.length,
                            }
                          : null,
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setCodexWikiState((prev) =>
                        prev
                          ? {
                              ...prev,
                              selectedIndex:
                                (prev.selectedIndex - 1 + prev.items.length) %
                                prev.items.length,
                            }
                          : null,
                      );
                    } else if (e.key === 'Enter' || e.key === 'Tab') {
                      const picked =
                        codexWikiState.items[codexWikiState.selectedIndex];
                      if (picked) {
                        e.preventDefault();
                        insertCodexWikiCandidate(picked);
                      }
                    }
                  }}
                  onBlur={() => {
                    setTimeout(() => setCodexWikiState(null), 160);
                  }}
                  placeholder="记录外貌、性格弧光、过往秘辛、势力关联或地理风貌… 输入 [[ 可引用其他词条"
                  className="font-serif-literary w-full resize-y rounded-[12px] p-3.5 text-[14px] leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />

                {/* 设定档案 [[词条]] 联想弹层 */}
                {codexWikiState ? (
                  <div
                    className="absolute right-0 left-0 z-40 mt-1 max-h-[220px] overflow-y-auto rounded-[14px] p-1.5 backdrop-blur-xl"
                    style={{
                      top: '100%',
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      boxShadow: 'var(--shadow-lg)',
                    }}
                  >
                    <div
                      className="flex items-center justify-between px-2.5 py-1 text-[10.5px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span>[[词条]] 设定引用联想</span>
                      <span>↑↓ · Enter / Tab 插入</span>
                    </div>
                    {codexWikiState.items.length === 0 ? (
                      <div
                        className="px-2.5 py-2 text-center text-[11.5px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        未找到匹配词条或章节
                      </div>
                    ) : (
                      codexWikiState.items.map((item, idx) => {
                        const active = idx === codexWikiState.selectedIndex;
                        return (
                          <button
                            key={`${item.targetType}-${item.targetId}`}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              insertCodexWikiCandidate(item);
                            }}
                            onMouseEnter={() =>
                              setCodexWikiState((prev) =>
                                prev ? { ...prev, selectedIndex: idx } : null,
                              )
                            }
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 text-left"
                            style={{
                              backgroundColor: active
                                ? 'var(--bg-subtle)'
                                : 'transparent',
                            }}
                          >
                            <div className="min-w-0 flex-1">
                              <div
                                className="truncate text-[12.5px] font-medium"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                [[{item.label}]]
                              </div>
                              {item.subtitle ? (
                                <div
                                  className="truncate text-[10.5px]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {item.subtitle}
                                </div>
                              ) : null}
                            </div>
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                              style={{
                                backgroundColor: 'var(--bg-base)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {item.targetType === 'chapter'
                                ? '章节'
                                : item.targetType === 'foreshadow'
                                  ? '伏笔'
                                  : item.entityKind === 'location'
                                    ? '地点'
                                    : item.entityKind === 'lore'
                                      ? '设定'
                                      : '角色'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : null}

                {/* 已识别的 [[词条]] 可点击跳转条 */}
                {inlineCodexWikiLinks.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className="text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      档案引用跳转：
                    </span>
                    {inlineCodexWikiLinks.map(({ term, resolved }) => (
                      <button
                        key={term}
                        type="button"
                        disabled={!resolved}
                        onClick={() => {
                          if (!resolved) return;
                          if (resolved.targetType === 'chapter') {
                            void handleJumpChapter(resolved.targetId);
                          } else {
                            setSelected({
                              kind: resolved.targetType,
                              id: resolved.targetId,
                            });
                          }
                        }}
                        title={
                          resolved
                            ? `点击跳转至「${resolved.label}」`
                            : `未找到名为「${term}」的词条`
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition-opacity hover:opacity-85 disabled:cursor-default disabled:opacity-50"
                        style={{
                          backgroundColor: resolved
                            ? 'var(--color-lore-bg)'
                            : 'var(--bg-subtle)',
                          color: resolved
                            ? 'var(--color-lore)'
                            : 'var(--text-muted)',
                        }}
                      >
                        <span>[[{term}]]</span>
                        {resolved ? (
                          <ArrowUpRight className="h-3 w-3" />
                        ) : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* 阶段演变时间线（按需折叠，单本体记录不同阶段的状态/定位/转折，联动写作与白板） */}
              {bookId ? (
                <EntityStageEvolutionPanel
                  bookId={bookId}
                  entityId={selectedEntity.id}
                  baseSummary={entSummary}
                  stages={bookStages}
                />
              ) : null}

              {/* 设定双链关系网络（双向出链/反链 + 点击跳转） */}
              <EntityDoubleLinksPanel
                bookId={bookId}
                currentEntity={selectedEntity}
                allEntities={entities}
                onJumpToEntity={(targetId) =>
                  setSelected({ kind: 'entity', id: targetId })
                }
              />

              {/* 自动统计的正文出场章节 */}
              <div
                className="rounded-[16px] p-4"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  className="mb-2 text-[12px] font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  正文出场章节（共 {appearances.length} 处）
                </div>
                {appearances.length === 0 ? (
                  <span
                    className="text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    暂未在章节正文中提及此词条
                  </span>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {appearances.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => void handleJumpChapter(ch.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Feather className="h-3 w-3" />
                        {ch.title}
                      </button>
                    ))}
                  </div>
                )}

                {/* [[...]] 反向链接（Obsidian Backlinks） */}
                {(() => {
                  const backlinks = allWikiReferences.filter(
                    (ref) =>
                      ref.targetType === 'entity' &&
                      ref.targetId === selectedEntity.id,
                  );
                  if (backlinks.length === 0) return null;
                  return (
                    <div
                      className="mt-3 pt-3"
                      style={{ borderTop: '1px dashed var(--border-subtle)' }}
                    >
                      <div
                        className="mb-1.5 text-[11.5px] font-medium"
                        style={{ color: 'var(--color-lore)' }}
                      >
                        [[双向引用]] 反向链接（{backlinks.length}）
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {backlinks.map((ref) => (
                          <button
                            key={`${ref.sourceType}-${ref.sourceId}`}
                            type="button"
                            onClick={() => {
                              if (ref.sourceType === 'chapter') {
                                void handleJumpChapter(ref.sourceId);
                              } else {
                                setSelected({
                                  kind: 'entity',
                                  id: ref.sourceId,
                                });
                              }
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition-opacity hover:opacity-85"
                            style={{
                              backgroundColor: 'var(--color-lore-bg)',
                              color: 'var(--color-lore)',
                            }}
                          >
                            <span>
                              {ref.sourceType === 'chapter' ? '章节 · ' : '设定 · '}
                              {ref.sourceTitle}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </form>
          ) : selectedForeshadow ? (
            <form
              onSubmit={(e) => void handleSaveForeshadow(e)}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold"
                  style={{
                    backgroundColor: FS_STATUS_META[selectedForeshadow.status].bg,
                    color: FS_STATUS_META[selectedForeshadow.status].color,
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  伏笔状态机 · {FS_STATUS_META[selectedForeshadow.status].label}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) =>
                      handleDeleteForeshadowWithToast(selectedForeshadow, e)
                    }
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[12px]"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      color: 'var(--danger-color)',
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    删除
                  </button>
                  <button
                    type="submit"
                    title="保存伏笔修改 (Ctrl+S)"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-4 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <Check className="h-3.5 w-3.5" />
                    保存伏笔
                    <span className="ml-0.5 text-[10px] opacity-65">Ctrl+S</span>
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={fsTitle}
                onChange={(e) => setFsTitle(e.target.value)}
                placeholder="伏笔简述…"
                className="font-serif-literary w-full bg-transparent text-[22px] font-semibold outline-none"
                style={{ color: 'var(--text-primary)' }}
              />

              {/* 所属剧情阶段（弹窗多选） */}
              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const itemKey = makeStageItemKey(
                    'foreshadowing',
                    selectedForeshadow.id,
                  );
                  const assignedIds = unifiedItemStageMap[itemKey] ?? [];
                  const assignedStages = bookStages.filter((s) =>
                    assignedIds.includes(s.id),
                  );
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setStageAssignTarget({
                            itemKey,
                            title: selectedForeshadow.title,
                          })
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium transition-colors hover:opacity-85"
                        style={{
                          backgroundColor: 'var(--color-stage-bg)',
                          color: 'var(--color-stage)',
                          border: '1px solid var(--color-stage)',
                        }}
                      >
                        <Flag className="h-3 w-3" />
                        <span>
                          {assignedStages.length > 0
                            ? `所属阶段 (${assignedStages.length})`
                            : '+ 选择所属阶段'}
                        </span>
                      </button>
                      {assignedStages.slice(0, 4).map((st) => (
                        <span
                          key={st.id}
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {st.name}
                        </span>
                      ))}
                      {assignedStages.length > 4 ? (
                        <span
                          className="text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          +{assignedStages.length - 4}
                        </span>
                      ) : null}
                    </>
                  );
                })()}
              </div>

              {/* 三态状态机快捷按钮 */}
              <div
                className="grid grid-cols-3 gap-1.5 rounded-[12px] p-1.5"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                {(['planted', 'hinted', 'resolved'] as const).map((stKey) => {
                  const active = selectedForeshadow.status === stKey;
                  const meta = FS_STATUS_META[stKey];
                  return (
                    <button
                      key={stKey}
                      type="button"
                      onClick={() =>
                        void cycleForeshadowingStatus(
                          selectedForeshadow.id,
                          stKey,
                        )
                      }
                      className="cursor-pointer rounded-[10px] py-2 text-[13px] font-medium transition-all"
                      style={{
                        backgroundColor: active
                          ? 'var(--bg-surface)'
                          : 'transparent',
                        color: active ? meta.color : 'var(--text-muted)',
                        boxShadow: active ? 'var(--shadow-sm)' : 'none',
                      }}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              <label className="flex flex-col gap-1 text-[12px]">
                <span style={{ color: 'var(--text-muted)' }}>正文原句摘录</span>
                <textarea
                  rows={3}
                  value={fsExcerpt}
                  onChange={(e) => setFsExcerpt(e.target.value)}
                  className="font-serif-literary w-full resize-none rounded-[12px] p-3 text-[14px] leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              <label className="flex flex-col gap-1 text-[12px]">
                <span style={{ color: 'var(--text-muted)' }}>
                  伏笔构思与回收计划
                </span>
                <textarea
                  rows={5}
                  value={fsNote}
                  onChange={(e) => setFsNote(e.target.value)}
                  placeholder="计划在后续哪一卷、哪一章揭晓反转？"
                  className="w-full resize-y rounded-[12px] p-3 text-[13px] leading-relaxed outline-none"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
            </form>
          ) : (
            <div
              className="flex flex-1 flex-col items-center justify-center gap-3 text-center"
              style={{ color: 'var(--text-muted)' }}
            >
              <InkEmptyIllustration variant="codex" className="h-16 w-20" />
              <div className="text-[13px]">
                从左侧选择一条阶段、角色、地点、设定或伏笔档案进行编辑
              </div>
              <button
                type="button"
                onClick={() => void handleCreateQuick('character')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-4 py-1.5 text-[12px] font-medium"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-surface)',
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                新建第一条角色档案
              </button>
            </div>
          )}
        </section>
      </div>

      {/* 阶段筛选弹窗 */}
      <StagePickerModal
        mode="filter"
        open={stageFilterModalOpen}
        stages={bookStages}
        stageMemberCounts={stageStats.byStageId}
        unassignedCount={stageStats.unassignedCount}
        selectedFilter={stageFilter}
        onSelectFilter={(next) => setStageFilter(next)}
        onAddStage={(name) => (bookId ? addStage(bookId, name, '', '') : null)}
        onClose={() => setStageFilterModalOpen(false)}
      />

      {/* 所属阶段多选弹窗 */}
      <StagePickerModal
        mode="assign"
        open={stageAssignTarget !== null}
        targetTitle={stageAssignTarget?.title ?? ''}
        stages={bookStages}
        stageMemberCounts={stageStats.byStageId}
        selectedStageIds={
          stageAssignTarget
            ? unifiedItemStageMap[stageAssignTarget.itemKey] ?? []
            : []
        }
        onToggleStage={(stageId) => {
          if (!stageAssignTarget) return;
          handleToggleItemStage(stageAssignTarget.itemKey, stageId);
        }}
        onClearAll={() => {
          if (!stageAssignTarget) return;
          const current = unifiedItemStageMap[stageAssignTarget.itemKey] ?? [];
          for (const sid of current) {
            handleToggleItemStage(stageAssignTarget.itemKey, sid);
          }
        }}
        onAddStage={(name) => (bookId ? addStage(bookId, name, '', '') : null)}
        onClose={() => setStageAssignTarget(null)}
      />

      {/* 自定义图标 / Emoji 弹窗 */}
      {iconPickerTarget ? (
        <div
          onClick={() => setIconPickerTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[348px] rounded-[20px] p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div
                  className="font-serif-literary truncate text-[15px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  更换图标 · {iconPickerTarget.label}
                </div>
                <div
                  className="text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  点选常用 Emoji，或输入任意符号/单字
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIconPickerTarget(null)}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {CODEX_EMOJI_PRESETS.map((em) => {
                const active = itemIconMap[iconPickerTarget.itemKey] === em;
                return (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      if (!bookId) return;
                      setItemIcon(bookId, iconPickerTarget.itemKey, em);
                      setIconPickerTarget(null);
                      showToast(`已更新「${iconPickerTarget.label}」图标`);
                    }}
                    className="flex h-10 cursor-pointer items-center justify-center rounded-[12px] text-[18px] transition-transform hover:scale-110"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-hover)'
                        : 'var(--bg-base)',
                      border: `1px solid ${
                        active ? 'var(--text-primary)' : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    {em}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!bookId) return;
                const val = customIconDraft.trim().slice(0, 4);
                if (!val) return;
                setItemIcon(bookId, iconPickerTarget.itemKey, val);
                setIconPickerTarget(null);
                showToast(`已更新「${iconPickerTarget.label}」图标`);
              }}
              className="mt-3 flex items-center gap-1.5"
            >
              <input
                type="text"
                value={customIconDraft}
                onChange={(e) => setCustomIconDraft(e.target.value)}
                placeholder="输入任意 Emoji 或单字（如：剑 / 🌙）"
                maxLength={4}
                className="min-w-0 flex-1 rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                className="cursor-pointer rounded-[10px] px-3 py-1.5 text-[12px] font-medium"
                style={{
                  backgroundColor: 'var(--text-primary)',
                  color: 'var(--bg-surface)',
                }}
              >
                应用
              </button>
            </form>

            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  if (!bookId) return;
                  setItemIcon(bookId, iconPickerTarget.itemKey, null);
                  setIconPickerTarget(null);
                  showToast('已恢复默认图标');
                }}
                className="cursor-pointer rounded-lg px-2.5 py-1 text-[11.5px] transition-colors hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-muted)' }}
              >
                恢复默认图标
              </button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </main>
  );
}
