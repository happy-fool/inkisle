import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Feather,
  Filter,
  Flag,
  MapPin,
  Maximize2,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { extractPlainTextFromTipTap } from '@/lib/wordCount';
import {
  makeStageItemKey,
  type StoryStage,
} from '@/stores/boardStageStore';
import type {
  Chapter,
  Entity,
  EntityKind,
  ForeshadowStatus,
  Foreshadowing,
} from '@/types/schema';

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

function getKindVisual(kind: EntityKind) {
  if (kind === 'character') {
    return {
      label: '角色',
      color: 'var(--color-char)',
      bg: 'var(--color-char-bg)',
      Icon: User,
    };
  }
  if (kind === 'location') {
    return {
      label: '地点',
      color: 'var(--color-loc)',
      bg: 'var(--color-loc-bg)',
      Icon: MapPin,
    };
  }
  return {
    label: '设定',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
    Icon: BookOpen,
  };
}

function splitTokens(raw: string): string[] {
  return raw
    .split(/[,，、]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

interface StagePillsRowProps {
  stages: StoryStage[];
  assignedStageIds: string[];
  onToggleStage: (stageId: string) => void;
}

function StagePillsRow({
  stages,
  assignedStageIds,
  onToggleStage,
}: StagePillsRowProps) {
  if (stages.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 pt-0.5">
      <span
        className="inline-flex items-center gap-0.5 text-[11px]"
        style={{ color: 'var(--text-muted)' }}
        title="点击勾选此档案所属剧情阶段（与白板阶段分区实时同步）"
      >
        <Flag className="h-2.5 w-2.5" />
        阶段
      </span>
      {stages.map((st) => {
        const active = assignedStageIds.includes(st.id);
        const shortName = st.name.split(/[·\s]/)[0] || st.name;
        return (
          <button
            key={st.id}
            type="button"
            onClick={() => onToggleStage(st.id)}
            title={`${active ? '移出' : '加入'}阶段「${st.name}」`}
            className="cursor-pointer rounded-full px-2 py-[1px] text-[11px] font-medium transition-colors"
            style={{
              backgroundColor: active
                ? 'var(--color-stage-bg)'
                : 'var(--bg-subtle)',
              color: active ? 'var(--color-stage)' : 'var(--text-muted)',
              border: `1px solid ${active ? 'var(--color-stage)' : 'transparent'}`,
            }}
          >
            {active ? `✓ ${shortName}` : shortName}
          </button>
        );
      })}
    </div>
  );
}

/* ==========================================================================
   1. 阶段要素卡片（可直接行内编辑阶段信息，并管理本阶段收录的要素）
   ========================================================================== */
interface CodexStageCardProps {
  stage: StoryStage;
  canDelete: boolean;
  entities: Entity[];
  foreshadowings: Foreshadowing[];
  itemStageMap: Record<string, string[]>;
  autoFocusTitle?: boolean;
  onUpdateStage: (
    stageId: string,
    patch: { name?: string; summary?: string; note?: string },
  ) => void;
  onDeleteStage: (stage: StoryStage, event?: React.MouseEvent) => void;
  onToggleItemInStage: (itemKey: string, stageId: string) => void;
  onFilterByStage: (stageId: string) => void;
  onOpenInSplit: (stageId: string) => void;
}

export function CodexStageCard({
  stage,
  canDelete,
  entities,
  foreshadowings,
  itemStageMap,
  autoFocusTitle = false,
  onUpdateStage,
  onDeleteStage,
  onToggleItemInStage,
  onFilterByStage,
  onOpenInSplit,
}: CodexStageCardProps) {
  const [name, setName] = useState(stage.name);
  const [summary, setSummary] = useState(stage.summary ?? '');
  const [note, setNote] = useState(stage.note ?? '');
  const [expanded, setExpanded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saveIndicator, setSaveIndicator] = useState<'idle' | 'saving' | 'saved'>(
    'idle',
  );

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftRef = useRef({ name, summary, note });
  latestDraftRef.current = { name, summary, note };
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (dirtyRef.current) return;
    setName(stage.name);
    setSummary(stage.summary ?? '');
    setNote(stage.note ?? '');
  }, [stage.name, stage.summary, stage.note]);

  const flushSave = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;

    const draft = latestDraftRef.current;
    onUpdateStage(stage.id, {
      name: draft.name.trim() || stage.name,
      summary: draft.summary.trim(),
      note: draft.note,
    });
    setSaveIndicator('saved');
    if (savedBadgeTimerRef.current) {
      clearTimeout(savedBadgeTimerRef.current);
    }
    savedBadgeTimerRef.current = setTimeout(() => {
      setSaveIndicator('idle');
    }, 1500);
  }, [stage.id, stage.name, onUpdateStage]);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    setSaveIndicator('saving');
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      flushSave();
    }, 400);
  }, [flushSave]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
      if (dirtyRef.current) flushSave();
    };
  }, [flushSave]);

  // 当前阶段已收录的所有要素
  const assignedMembers = useMemo(() => {
    const list: Array<{
      itemKey: string;
      label: string;
      color: string;
      bg: string;
    }> = [];
    for (const ent of entities) {
      const itemKey = makeStageItemKey('entity', ent.id);
      if ((itemStageMap[itemKey] ?? []).includes(stage.id)) {
        const vis = getKindVisual(ent.kind);
        list.push({
          itemKey,
          label: ent.name,
          color: vis.color,
          bg: vis.bg,
        });
      }
    }
    for (const fs of foreshadowings) {
      const itemKey = makeStageItemKey('foreshadowing', fs.id);
      if ((itemStageMap[itemKey] ?? []).includes(stage.id)) {
        list.push({
          itemKey,
          label: `✦ ${fs.title}`,
          color: 'var(--color-fs)',
          bg: 'var(--color-fs-bg)',
        });
      }
    }
    return list;
  }, [entities, foreshadowings, itemStageMap, stage.id]);

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { type: 'spring', stiffness: 380, damping: 30 } }}
      className="group flex flex-col"
    >
      {/* 阶段文件夹索引页签（强调阶段是「容器」造型） */}
      <div className="flex items-end px-3">
        <span
          className="inline-flex items-center gap-1 rounded-t-[10px] px-2.5 py-0.5 text-[11px] font-semibold"
          style={{
            backgroundColor: 'var(--color-stage-bg)',
            color: 'var(--color-stage)',
            border: '1px solid var(--border-strong)',
            borderBottom: 'none',
          }}
        >
          <Flag className="h-2.5 w-2.5" />
          剧情阶段容器 · {assignedMembers.length} 项
        </span>
      </div>

      <div
        className="flex flex-1 flex-col justify-between overflow-hidden rounded-[16px] rounded-tl-[6px] transition-shadow hover:shadow-md"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1.5px solid var(--border-strong)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        {/* 顶行 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: 'var(--color-stage-bg)',
                color: 'var(--color-stage)',
              }}
            >
              <Flag className="h-3 w-3" />
              剧情阶段
            </span>
            <span
              className="text-[11px] tabular-nums"
              style={{ color: 'var(--text-muted)' }}
            >
              {assignedMembers.length} 项要素
            </span>
            {saveIndicator === 'saving' ? (
              <span
                className="text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                保存中…
              </span>
            ) : saveIndicator === 'saved' ? (
              <span
                className="inline-flex items-center gap-0.5 text-[11px]"
                style={{ color: 'var(--color-loc)' }}
              >
                <Check className="h-2.5 w-2.5" />
                已保存
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              onClick={() => onOpenInSplit(stage.id)}
              title="在分栏精编中展开"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            {canDelete ? (
              <button
                type="button"
                onClick={(e) => onDeleteStage(stage, e)}
                title="移入回收站"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
                style={{ color: 'var(--danger-color)' }}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        </div>

        {/* 阶段名称（行内编辑） */}
        <input
          type="text"
          autoFocus={autoFocusTitle}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            scheduleSave();
          }}
          onBlur={flushSave}
          placeholder="输入阶段名称（如：阶段一 · 起势）…"
          aria-label="阶段名称"
          className="font-serif-literary w-full rounded-[6px] bg-transparent px-1 py-0.5 text-[17px] font-semibold outline-none transition-colors focus:bg-[var(--bg-base)]"
          style={{ color: 'var(--text-primary)' }}
        />

        {/* 一句话定位 */}
        <input
          type="text"
          value={summary}
          onChange={(e) => {
            setSummary(e.target.value);
            scheduleSave();
          }}
          onBlur={flushSave}
          placeholder="本阶段的核心主题或剧情转折…"
          aria-label="阶段定位"
          className="w-full rounded-[6px] px-2.5 py-1.5 text-[12px] outline-none"
          style={{
            backgroundColor: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        />

        {/* 阶段详细规划笔记 */}
        <div className="relative">
          <textarea
            rows={expanded ? 5 : 2}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              scheduleSave();
            }}
            onBlur={flushSave}
            placeholder="记录本阶段的关键事件、出场人物关系变化与节奏安排…"
            aria-label="阶段详细规划"
            className="font-serif-literary w-full resize-none rounded-[10px] px-2.5 py-2 text-[13px] leading-relaxed outline-none"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="absolute right-2 bottom-2 inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] opacity-75 hover:opacity-100"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {expanded ? (
              <>
                <ChevronUp className="h-2.5 w-2.5" />
                收起
              </>
            ) : (
              <>
                <ChevronDown className="h-2.5 w-2.5" />
                展开
              </>
            )}
          </button>
        </div>

        {/* 本阶段已收录的角色 / 地点 / 设定 / 伏笔 */}
        <div
          className="rounded-[10px] p-2.5"
          style={{
            backgroundColor: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-medium"
              style={{ color: 'var(--text-muted)' }}
            >
              本阶段收录要素
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors"
              style={{
                backgroundColor: pickerOpen
                  ? 'var(--text-primary)'
                  : 'var(--bg-surface)',
                color: pickerOpen
                  ? 'var(--bg-surface)'
                  : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <Plus className="h-2.5 w-2.5" />
              {pickerOpen ? '完成收录' : '收录要素'}
            </button>
          </div>

          {assignedMembers.length === 0 ? (
            <p
              className="m-0 text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              暂未收录要素，点击「收录要素」或在任意设定卡片上勾选本阶段。
            </p>
          ) : (
            <div className="flex flex-wrap gap-1">
              {assignedMembers.map((member) => (
                <span
                  key={member.itemKey}
                  className="inline-flex max-w-[140px] items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                  style={{ backgroundColor: member.bg, color: member.color }}
                >
                  <span className="truncate">{member.label}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleItemInStage(member.itemKey, stage.id)
                    }
                    title={`从「${stage.name}」移出`}
                    className="cursor-pointer opacity-65 hover:opacity-100"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* 展开勾选面板：把全书角色/地点/设定/伏笔加入此阶段 */}
          <AnimatePresence initial={false}>
            {pickerOpen ? (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="mt-2 max-h-[148px] overflow-y-auto pt-2"
                style={{ borderTop: '1px dashed var(--border-subtle)' }}
              >
                <div className="flex flex-wrap gap-1">
                  {entities.map((ent) => {
                    const itemKey = makeStageItemKey('entity', ent.id);
                    const checked = (itemStageMap[itemKey] ?? []).includes(
                      stage.id,
                    );
                    const vis = getKindVisual(ent.kind);
                    return (
                      <button
                        key={itemKey}
                        type="button"
                        onClick={() => onToggleItemInStage(itemKey, stage.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-all"
                        style={{
                          backgroundColor: checked
                            ? vis.bg
                            : 'var(--bg-surface)',
                          color: checked ? vis.color : 'var(--text-secondary)',
                          border: `1px solid ${checked ? vis.color : 'var(--border-subtle)'}`,
                        }}
                      >
                        {checked ? <Check className="h-2.5 w-2.5" /> : null}
                        <span>{ent.name}</span>
                      </button>
                    );
                  })}
                  {foreshadowings.map((fs) => {
                    const itemKey = makeStageItemKey('foreshadowing', fs.id);
                    const checked = (itemStageMap[itemKey] ?? []).includes(
                      stage.id,
                    );
                    return (
                      <button
                        key={itemKey}
                        type="button"
                        onClick={() => onToggleItemInStage(itemKey, stage.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-all"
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
                        {checked ? <Check className="h-2.5 w-2.5" /> : null}
                        <span>✦ {fs.title}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* 底栏：一键筛选查看本阶段所有成员 */}
      <div
        className="flex items-center justify-between gap-2 px-4 py-2.5 text-[11px]"
        style={{
          backgroundColor: 'var(--bg-base)',
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <span>与白板阶段分区实时同步</span>
        <button
          type="button"
          onClick={() => onFilterByStage(stage.id)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
          style={{
            backgroundColor: 'var(--color-stage-bg)',
            color: 'var(--color-stage)',
          }}
        >
          <Filter className="h-2.5 w-2.5" />
          仅看本阶段要素
        </button>
      </div>
      </div>
    </motion.article>
  );
}

/* ==========================================================================
   2. 角色 / 地点 / 设定 卡片（支持直接行内编辑 + 勾选所属阶段）
   ========================================================================== */
interface CodexEntityCardProps {
  entity: Entity;
  chapters: Chapter[];
  stages: StoryStage[];
  assignedStageIds: string[];
  autoFocusTitle?: boolean;
  onToggleStage: (stageId: string) => void;
  onUpdate: (
    id: string,
    patch: {
      name?: string;
      aliases?: string[];
      summary?: string;
      detailsMd?: string;
      tags?: string[];
    },
  ) => Promise<Entity | null>;
  onDelete: (entity: Entity, event?: React.MouseEvent) => void;
  onOpenInSplit: (entityId: string) => void;
  onJumpChapter: (chapterId: string) => void;
}

export function CodexEntityCard({
  entity,
  chapters,
  stages,
  assignedStageIds,
  autoFocusTitle = false,
  onToggleStage,
  onUpdate,
  onDelete,
  onOpenInSplit,
  onJumpChapter,
}: CodexEntityCardProps) {
  const vis = getKindVisual(entity.kind);
  const Icon = vis.Icon;

  const [name, setName] = useState(entity.name);
  const [summary, setSummary] = useState(entity.summary);
  const [aliasesText, setAliasesText] = useState(entity.aliases.join('、'));
  const [tagsText, setTagsText] = useState(entity.tags.join('、'));
  const [detailsMd, setDetailsMd] = useState(entity.detailsMd);
  const [expanded, setExpanded] = useState(false);
  const [saveIndicator, setSaveIndicator] = useState<'idle' | 'saving' | 'saved'>(
    'idle',
  );

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftRef = useRef({
    name,
    summary,
    aliasesText,
    tagsText,
    detailsMd,
  });
  latestDraftRef.current = { name, summary, aliasesText, tagsText, detailsMd };
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (dirtyRef.current) return;
    setName(entity.name);
    setSummary(entity.summary);
    setAliasesText(entity.aliases.join('、'));
    setTagsText(entity.tags.join('、'));
    setDetailsMd(entity.detailsMd);
  }, [
    entity.name,
    entity.summary,
    entity.aliases,
    entity.tags,
    entity.detailsMd,
  ]);

  const flushSave = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;

    const draft = latestDraftRef.current;
    const trimmedName = draft.name.trim() || entity.name;
    setSaveIndicator('saving');
    await onUpdate(entity.id, {
      name: trimmedName,
      summary: draft.summary.trim(),
      aliases: splitTokens(draft.aliasesText),
      tags: splitTokens(draft.tagsText),
      detailsMd: draft.detailsMd,
    });
    setSaveIndicator('saved');
    if (savedBadgeTimerRef.current) {
      clearTimeout(savedBadgeTimerRef.current);
    }
    savedBadgeTimerRef.current = setTimeout(() => {
      setSaveIndicator('idle');
    }, 1500);
  }, [entity.id, entity.name, onUpdate]);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    setSaveIndicator('saving');
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      void flushSave();
    }, 450);
  }, [flushSave]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
      if (dirtyRef.current) {
        void flushSave();
      }
    };
  }, [flushSave]);

  const appearances = useMemo(() => {
    const terms = [name, ...splitTokens(aliasesText)]
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);
    if (terms.length === 0) return [];
    return chapters.filter((ch) => {
      const plain = extractPlainTextFromTipTap(ch.contentJson);
      return terms.some((t) => plain.includes(t));
    });
  }, [name, aliasesText, chapters]);

  const renderedTags = useMemo(() => splitTokens(tagsText), [tagsText]);

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { type: 'spring', stiffness: 380, damping: 30 } }}
      className="group flex flex-col justify-between overflow-hidden rounded-[22px] transition-shadow hover:shadow-md"
      style={{
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      {/* 顶部语义色条 */}
      <div className="h-[4px] w-full" style={{ backgroundColor: vis.color }} />

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        {/* 顶行：分类胶囊 + 保存状态 + 操作按钮 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: vis.bg, color: vis.color }}
            >
              <Icon className="h-3 w-3" />
              {vis.label}
            </span>
            {saveIndicator === 'saving' ? (
              <span
                className="text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                保存中…
              </span>
            ) : saveIndicator === 'saved' ? (
              <span
                className="inline-flex items-center gap-0.5 text-[11px]"
                style={{ color: 'var(--color-loc)' }}
              >
                <Check className="h-2.5 w-2.5" />
                已保存
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              onClick={() => onOpenInSplit(entity.id)}
              title="在分栏精编中展开"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={(e) => onDelete(entity, e)}
              title="移入回收站"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
              style={{ color: 'var(--danger-color)' }}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* 名称（角色卡自带古典字章印鉴，区分造型） */}
        <div className="flex items-center gap-2.5">
          {entity.kind === 'character' ? (
            <span
              className="font-serif-literary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-[15px] font-semibold select-none"
              style={{
                backgroundColor: 'var(--color-char-bg)',
                color: 'var(--color-char)',
                border: '1.5px solid var(--color-char)',
              }}
              aria-hidden="true"
            >
              {(name.trim() || '角').slice(0, 1)}
            </span>
          ) : null}
          <input
            type="text"
            autoFocus={autoFocusTitle}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              scheduleSave();
            }}
            onBlur={() => void flushSave()}
            placeholder={`输入${vis.label}名称…`}
            aria-label={`${vis.label}名称`}
            className="font-serif-literary min-w-0 flex-1 rounded-[6px] bg-transparent px-1 py-0.5 text-[17px] font-semibold outline-none transition-colors focus:bg-[var(--bg-base)]"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        {/* 一句话定位 */}
        <input
          type="text"
          value={summary}
          onChange={(e) => {
            setSummary(e.target.value);
            scheduleSave();
          }}
          onBlur={() => void flushSave()}
          placeholder="一句话身份 / 定位（如：主角 · 听潮人）"
          aria-label="一句话定位"
          className="w-full rounded-[6px] px-2.5 py-1.5 text-[12px] outline-none transition-colors"
          style={{
            backgroundColor: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        />

        {/* 详细设定笔记 */}
        <div className="relative">
          <textarea
            rows={expanded ? 6 : 3}
            value={detailsMd}
            onChange={(e) => {
              setDetailsMd(e.target.value);
              scheduleSave();
            }}
            onBlur={() => void flushSave()}
            placeholder="记录外貌性格、背景秘密、地理风貌或规则设定…"
            aria-label="详细设定档案"
            className="font-serif-literary w-full resize-none rounded-[10px] px-2.5 py-2 text-[13px] leading-relaxed outline-none transition-colors"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            title={expanded ? '收起笔记区' : '展开笔记区'}
            className="absolute right-2 bottom-2 inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] opacity-75 transition-opacity hover:opacity-100"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            {expanded ? (
              <>
                <ChevronUp className="h-2.5 w-2.5" />
                收起
              </>
            ) : (
              <>
                <ChevronDown className="h-2.5 w-2.5" />
                展开
              </>
            )}
          </button>
        </div>

        {/* 别名与标签 */}
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="text"
            value={aliasesText}
            onChange={(e) => {
              setAliasesText(e.target.value);
              scheduleSave();
            }}
            onBlur={() => void flushSave()}
            placeholder="别名（顿号分隔）"
            title="别名供正文自动标注与 @/# 联想"
            className="min-w-0 rounded-[6px] px-2 py-1 text-[11px] outline-none"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          />
          <input
            type="text"
            value={tagsText}
            onChange={(e) => {
              setTagsText(e.target.value);
              scheduleSave();
            }}
            onBlur={() => void flushSave()}
            placeholder="标签（顿号分隔）"
            title="分类标签"
            className="min-w-0 rounded-[6px] px-2 py-1 text-[11px] outline-none"
            style={{
              backgroundColor: 'var(--bg-base)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          />
        </div>

        {/* 所属阶段快捷勾选 */}
        <StagePillsRow
          stages={stages}
          assignedStageIds={assignedStageIds}
          onToggleStage={onToggleStage}
        />

        {renderedTags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            <Tag
              className="h-2.5 w-2.5 shrink-0"
              style={{ color: 'var(--text-muted)' }}
            />
            {renderedTags.slice(0, 5).map((tag) => (
              <span
                key={tag}
                className="rounded-full px-2 py-[1px] text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* 底栏：出场章节直达 */}
      <div
        className="flex flex-wrap items-center justify-between gap-1.5 px-4 py-2.5 text-[11px]"
        style={{
          backgroundColor: 'var(--bg-base)',
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <span>
          {appearances.length > 0
            ? `正文出场 ${appearances.length} 章`
            : '正文尚未提及'}
        </span>
        {appearances[0] ? (
          <button
            type="button"
            onClick={() => onJumpChapter(appearances[0]!.id)}
            className="inline-flex max-w-[160px] cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
            title={`跳转至「${appearances[0].title}」`}
          >
            <Feather className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{appearances[0].title}</span>
          </button>
        ) : null}
      </div>
    </motion.article>
  );
}

/* ==========================================================================
   3. 伏笔卡片（支持直接行内编辑 + 三态切换 + 勾选所属阶段）
   ========================================================================== */
interface CodexForeshadowCardProps {
  foreshadowing: Foreshadowing;
  chapters: Chapter[];
  stages: StoryStage[];
  assignedStageIds: string[];
  autoFocusTitle?: boolean;
  onToggleStage: (stageId: string) => void;
  onUpdate: (
    id: string,
    patch: { title?: string; excerpt?: string; note?: string },
  ) => Promise<Foreshadowing | null>;
  onChangeStatus: (id: string, status: ForeshadowStatus) => Promise<unknown>;
  onDelete: (fs: Foreshadowing, event?: React.MouseEvent) => void;
  onOpenInSplit: (fsId: string) => void;
  onJumpChapter: (chapterId: string) => void;
}

export function CodexForeshadowCard({
  foreshadowing,
  chapters,
  stages,
  assignedStageIds,
  autoFocusTitle = false,
  onToggleStage,
  onUpdate,
  onChangeStatus,
  onDelete,
  onOpenInSplit,
  onJumpChapter,
}: CodexForeshadowCardProps) {
  const statusMeta = FS_STATUS_META[foreshadowing.status];
  const plantedChapter = useMemo(
    () =>
      foreshadowing.plantedChapterId
        ? chapters.find((c) => c.id === foreshadowing.plantedChapterId) ?? null
        : null,
    [chapters, foreshadowing.plantedChapterId],
  );

  const [title, setTitle] = useState(foreshadowing.title);
  const [excerpt, setExcerpt] = useState(foreshadowing.excerpt);
  const [note, setNote] = useState(foreshadowing.note);
  const [saveIndicator, setSaveIndicator] = useState<'idle' | 'saving' | 'saved'>(
    'idle',
  );

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftRef = useRef({ title, excerpt, note });
  latestDraftRef.current = { title, excerpt, note };
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (dirtyRef.current) return;
    setTitle(foreshadowing.title);
    setExcerpt(foreshadowing.excerpt);
    setNote(foreshadowing.note);
  }, [foreshadowing.title, foreshadowing.excerpt, foreshadowing.note]);

  const flushSave = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;

    const draft = latestDraftRef.current;
    setSaveIndicator('saving');
    await onUpdate(foreshadowing.id, {
      title: draft.title.trim() || foreshadowing.title,
      excerpt: draft.excerpt.trim(),
      note: draft.note.trim(),
    });
    setSaveIndicator('saved');
    if (savedBadgeTimerRef.current) {
      clearTimeout(savedBadgeTimerRef.current);
    }
    savedBadgeTimerRef.current = setTimeout(() => {
      setSaveIndicator('idle');
    }, 1500);
  }, [foreshadowing.id, foreshadowing.title, onUpdate]);

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    setSaveIndicator('saving');
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      void flushSave();
    }, 450);
  }, [flushSave]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (savedBadgeTimerRef.current) clearTimeout(savedBadgeTimerRef.current);
      if (dirtyRef.current) {
        void flushSave();
      }
    };
  }, [flushSave]);

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ layout: { type: 'spring', stiffness: 380, damping: 30 } }}
      className="group relative flex flex-col justify-between overflow-hidden rounded-[16px] rounded-tr-[6px] transition-shadow hover:shadow-md"
      style={{
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        borderTop: `3px dashed ${statusMeta.color}`,
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      {/* 伏笔便签右上书签折角点缀 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 h-5 w-5"
        style={{
          backgroundColor: statusMeta.bg,
          clipPath: 'polygon(0 0, 100% 0, 100% 100%)',
        }}
      />

      <div className="flex flex-1 flex-col gap-2.5 p-4">
        {/* 顶行 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
              style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
            >
              <Sparkles className="h-3 w-3" />
              伏笔
            </span>
            {saveIndicator === 'saving' ? (
              <span
                className="text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                保存中…
              </span>
            ) : saveIndicator === 'saved' ? (
              <span
                className="inline-flex items-center gap-0.5 text-[11px]"
                style={{ color: 'var(--color-loc)' }}
              >
                <Check className="h-2.5 w-2.5" />
                已保存
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
            <button
              type="button"
              onClick={() => onOpenInSplit(foreshadowing.id)}
              title="在分栏精编中展开"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={(e) => onDelete(foreshadowing, e)}
              title="移入回收站"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
              style={{ color: 'var(--danger-color)' }}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* 伏笔标题 */}
        <input
          type="text"
          autoFocus={autoFocusTitle}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            scheduleSave();
          }}
          onBlur={() => void flushSave()}
          placeholder="输入伏笔简述…"
          aria-label="伏笔简述"
          className="font-serif-literary w-full rounded-[6px] bg-transparent px-1 py-0.5 text-[16px] font-semibold outline-none transition-colors focus:bg-[var(--bg-base)]"
          style={{ color: 'var(--text-primary)' }}
        />

        {/* 三态状态机快捷切换 */}
        <div
          className="grid grid-cols-3 gap-1 rounded-[10px] p-1"
          style={{ backgroundColor: 'var(--bg-subtle)' }}
        >
          {(['planted', 'hinted', 'resolved'] as const).map((stKey) => {
            const active = foreshadowing.status === stKey;
            const meta = FS_STATUS_META[stKey];
            return (
              <button
                key={stKey}
                type="button"
                onClick={() => void onChangeStatus(foreshadowing.id, stKey)}
                className="cursor-pointer rounded-[6px] py-1 text-[11px] font-medium transition-all"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? meta.color : 'var(--text-muted)',
                  boxShadow: active ? 'var(--shadow-sm)' : 'none',
                }}
              >
                {meta.label}
              </button>
            );
          })}
        </div>

        {/* 正文原句摘录 */}
        <textarea
          rows={2}
          value={excerpt}
          onChange={(e) => {
            setExcerpt(e.target.value);
            scheduleSave();
          }}
          onBlur={() => void flushSave()}
          placeholder="正文线索原句摘录…"
          aria-label="正文原句摘录"
          className="font-serif-literary w-full resize-none rounded-[10px] py-1.5 pr-2.5 pl-3 text-[13px] leading-relaxed outline-none"
          style={{
            backgroundColor: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
            borderLeft: `3px solid ${statusMeta.color}`,
            color: 'var(--text-primary)',
          }}
        />

        {/* 构思与回收计划 */}
        <textarea
          rows={2}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            scheduleSave();
          }}
          onBlur={() => void flushSave()}
          placeholder="回收构思与反转计划（选填）…"
          aria-label="回收计划备注"
          className="w-full resize-none rounded-[10px] px-2.5 py-1.5 text-[12px] leading-relaxed outline-none"
          style={{
            backgroundColor: 'var(--bg-base)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        />

        {/* 所属阶段快捷勾选 */}
        <StagePillsRow
          stages={stages}
          assignedStageIds={assignedStageIds}
          onToggleStage={onToggleStage}
        />
      </div>

      {/* 底栏：埋设章节跳转 */}
      <div
        className="flex items-center justify-between gap-2 px-4 py-2.5 text-[11px]"
        style={{
          backgroundColor: 'var(--bg-base)',
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <span>埋设出处</span>
        {plantedChapter ? (
          <button
            type="button"
            onClick={() => onJumpChapter(plantedChapter.id)}
            className="inline-flex max-w-[170px] cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-80"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Feather className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{plantedChapter.title}</span>
          </button>
        ) : (
          <span>未绑定章节</span>
        )}
      </div>
    </motion.article>
  );
}
