import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Layers,
  Link2,
  MapPin,
  Minus,
  Plus,
  User,
  X,
} from 'lucide-react';
import { EntityDoubleLinkPickerModal } from '@/features/codex/EntityDoubleLinkPickerModal';
import { makeStageItemKey } from '@/stores/boardStageStore';
import {
  useEntityLinkStore,
  type EdgeArrowMode,
  type EntityRelationLink,
} from '@/stores/entityLinkStore';
import { useMultiBoardStore } from '@/stores/multiBoardStore';
import { useUiStore } from '@/stores/uiStore';
import type { Entity } from '@/types/schema';

interface EntityDoubleLinksPanelProps {
  bookId: string | null;
  currentEntity: Entity;
  allEntities: Entity[];
  onJumpToEntity: (entityId: string) => void;
}

const KIND_STYLE = {
  character: {
    label: '角色',
    color: 'var(--color-char)',
    bg: 'var(--color-char-bg)',
    Icon: User,
  },
  location: {
    label: '地点',
    color: 'var(--color-loc)',
    bg: 'var(--color-loc-bg)',
    Icon: MapPin,
  },
  lore: {
    label: '设定',
    color: 'var(--color-lore)',
    bg: 'var(--color-lore-bg)',
    Icon: BookOpen,
  },
} as const;

export function EntityDoubleLinksPanel({
  bookId,
  currentEntity,
  allEntities,
  onJumpToEntity,
}: EntityDoubleLinksPanelProps) {
  const byBookId = useEntityLinkStore((s) => s.byBookId);
  const addLink = useEntityLinkStore((s) => s.addLink);
  const updateLinkStyle = useEntityLinkStore((s) => s.updateLinkStyle);
  const removeLink = useEntityLinkStore((s) => s.removeLink);
  const createBoard = useMultiBoardStore((s) => s.createBoard);
  const setActiveMode = useUiStore((s) => s.setActiveMode);
  const showToast = useUiStore((s) => s.showToast);

  const cycleArrowMode = (current: EdgeArrowMode | undefined): EdgeArrowMode => {
    const order: EdgeArrowMode[] = ['end', 'both', 'start', 'none'];
    const idx = order.indexOf(current ?? 'end');
    return order[(idx + 1) % order.length]!;
  };

  const renderArrowBadge = (
    arrowMode: EdgeArrowMode | undefined,
    relationLabel: string,
  ) => {
    const mode = arrowMode ?? 'end';
    if (mode === 'both') {
      return (
        <>
          <ArrowLeft className="h-3 w-3 shrink-0" />
          <span>{relationLabel}</span>
          <ArrowRight className="h-3 w-3 shrink-0" />
        </>
      );
    }
    if (mode === 'none') {
      return (
        <>
          <Minus className="h-2.5 w-2.5 shrink-0 opacity-65" />
          <span>{relationLabel}</span>
          <Minus className="h-2.5 w-2.5 shrink-0 opacity-65" />
        </>
      );
    }
    if (mode === 'start') {
      return (
        <>
          <ArrowLeft className="h-3 w-3 shrink-0" />
          <span>{relationLabel}</span>
          <Minus className="h-2.5 w-2.5 shrink-0 opacity-50" />
        </>
      );
    }
    return (
      <>
        <Minus className="h-2.5 w-2.5 shrink-0 opacity-50" />
        <span>{relationLabel}</span>
        <ArrowRight className="h-3 w-3 shrink-0" />
      </>
    );
  };

  const arrowModeTitle = (arrowMode: EdgeArrowMode | undefined): string => {
    const mode = arrowMode ?? 'end';
    if (mode === 'both') return '双向箭头（点击切换方向）';
    if (mode === 'none') return '无箭头连线（点击切换方向）';
    if (mode === 'start') return '反向箭头（点击切换方向）';
    return '单向箭头（点击切换方向）';
  };

  const [pickerOpen, setPickerOpen] = useState(false);

  const entityMap = useMemo(
    () => new Map(allEntities.map((e) => [e.id, e])),
    [allEntities],
  );

  const bookLinks = useMemo<EntityRelationLink[]>(
    () => (bookId ? byBookId[bookId] : undefined) ?? [],
    [bookId, byBookId],
  );

  const outgoingLinks = useMemo(
    () =>
      bookLinks
        .filter((l) => l.sourceEntityId === currentEntity.id)
        .map((link) => ({
          link,
          peer: entityMap.get(link.targetEntityId) ?? null,
        }))
        .filter(
          (x): x is { link: EntityRelationLink; peer: Entity } =>
            x.peer !== null,
        ),
    [bookLinks, currentEntity.id, entityMap],
  );

  const incomingLinks = useMemo(
    () =>
      bookLinks
        .filter((l) => l.targetEntityId === currentEntity.id)
        .map((link) => ({
          link,
          peer: entityMap.get(link.sourceEntityId) ?? null,
        }))
        .filter(
          (x): x is { link: EntityRelationLink; peer: Entity } =>
            x.peer !== null,
        ),
    [bookLinks, currentEntity.id, entityMap],
  );

  const existingPeerIds = useMemo(() => {
    const set = new Set<string>();
    for (const x of outgoingLinks) set.add(x.peer.id);
    for (const x of incomingLinks) set.add(x.peer.id);
    return set;
  }, [outgoingLinks, incomingLinks]);

  return (
    <div
      className="flex flex-col gap-2.5 rounded-[16px] p-3.5"
      style={{
        backgroundColor: 'var(--bg-base)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Link2
            className="h-3.5 w-3.5"
            style={{ color: 'var(--color-lore)' }}
          />
          <span
            className="text-[12.5px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            设定双链关系（出链 {outgoingLinks.length} · 反链{' '}
            {incomingLinks.length}）
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {outgoingLinks.length + incomingLinks.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (!bookId) return;
                const keys = [
                  makeStageItemKey('entity', currentEntity.id),
                  ...outgoingLinks.map((x) =>
                    makeStageItemKey('entity', x.peer.id),
                  ),
                  ...incomingLinks.map((x) =>
                    makeStageItemKey('entity', x.peer.id),
                  ),
                ];
                createBoard(bookId, `${currentEntity.name} · 关系网`, keys);
                setActiveMode('board');
                showToast(
                  `已为「${currentEntity.name}」及 ${keys.length - 1} 个双链设定生成专题白板`,
                );
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <Layers
                className="h-3 w-3"
                style={{ color: 'var(--color-lore)' }}
              />
              白板查看关系网
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--color-lore-bg)',
              color: 'var(--color-lore)',
            }}
          >
            <Plus className="h-3 w-3" />
            建立双链
          </button>
        </div>
      </div>

      {/* 出链与反链展示（统一清晰展示 起点主体 ── 关系箭头 → 终点主体，左右方向与白板完全一致） */}
      {outgoingLinks.length === 0 && incomingLinks.length === 0 ? (
        <p
          className="m-0 text-[11.5px]"
          style={{ color: 'var(--text-muted)' }}
        >
          暂无双链关系。点击右上角「建立双链」打开复选弹窗，可将「修炼体系」批量双链至各职业分支，并自动同步至白板。
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {outgoingLinks.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {outgoingLinks.map(({ link, peer }) => {
                const st = KIND_STYLE[peer.kind];
                const PeerIcon = st.Icon;
                const SelfIcon = KIND_STYLE[currentEntity.kind].Icon;
                const isDashed = link.lineStyle === 'dashed';
                return (
                  <div
                    key={link.id}
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: isDashed
                        ? '1px dashed var(--color-fs)'
                        : '1px solid var(--border-strong)',
                    }}
                  >
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <SelfIcon className="h-2.5 w-2.5 opacity-70" />
                      {currentEntity.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!bookId) return;
                        const next = cycleArrowMode(link.arrowMode);
                        updateLinkStyle(bookId, link.id, { arrowMode: next });
                      }}
                      title={arrowModeTitle(link.arrowMode)}
                      className="inline-flex cursor-pointer items-center gap-0.5 text-[10.5px] font-medium hover:opacity-80"
                      style={{
                        color: isDashed ? 'var(--color-fs)' : 'var(--color-lore)',
                      }}
                    >
                      {renderArrowBadge(link.arrowMode, link.relationLabel)}
                    </button>
                    <button
                      type="button"
                      onClick={() => onJumpToEntity(peer.id)}
                      className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline"
                      style={{ color: st.color }}
                    >
                      <PeerIcon className="h-3 w-3" />
                      {peer.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!bookId) return;
                        updateLinkStyle(bookId, link.id, {
                          lineStyle: isDashed ? 'solid' : 'dashed',
                        });
                      }}
                      title={
                        isDashed
                          ? '当前虚线（点击切换为实线，同步白板）'
                          : '当前实线（点击切换为虚线，同步白板）'
                      }
                      className="cursor-pointer rounded px-1 text-[10px] opacity-65 transition-opacity hover:opacity-100"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: isDashed
                          ? 'var(--color-fs)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {isDashed ? '虚' : '实'}
                    </button>
                    <button
                      type="button"
                      onClick={() => bookId && removeLink(bookId, link.id)}
                      title="解除双链"
                      className="cursor-pointer opacity-50 hover:opacity-100"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {incomingLinks.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {incomingLinks.map(({ link, peer }) => {
                const st = KIND_STYLE[peer.kind];
                const PeerIcon = st.Icon;
                const SelfIcon = KIND_STYLE[currentEntity.kind].Icon;
                const isDashed = link.lineStyle === 'dashed';
                return (
                  <div
                    key={link.id}
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: isDashed
                        ? '1px dashed var(--color-fs)'
                        : '1px solid var(--border-strong)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onJumpToEntity(peer.id)}
                      className="inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline"
                      style={{ color: st.color }}
                    >
                      <PeerIcon className="h-3 w-3" />
                      {peer.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!bookId) return;
                        const next = cycleArrowMode(link.arrowMode);
                        updateLinkStyle(bookId, link.id, { arrowMode: next });
                      }}
                      title={arrowModeTitle(link.arrowMode)}
                      className="inline-flex cursor-pointer items-center gap-0.5 text-[10.5px] font-medium hover:opacity-80"
                      style={{
                        color: isDashed ? 'var(--color-fs)' : 'var(--text-muted)',
                      }}
                    >
                      {renderArrowBadge(link.arrowMode, link.relationLabel)}
                    </button>
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <SelfIcon className="h-2.5 w-2.5 opacity-70" />
                      {currentEntity.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!bookId) return;
                        updateLinkStyle(bookId, link.id, {
                          lineStyle: isDashed ? 'solid' : 'dashed',
                        });
                      }}
                      title={
                        isDashed
                          ? '当前虚线（点击切换为实线，同步白板）'
                          : '当前实线（点击切换为虚线，同步白板）'
                      }
                      className="cursor-pointer rounded px-1 text-[10px] opacity-65 transition-opacity hover:opacity-100"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: isDashed
                          ? 'var(--color-fs)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {isDashed ? '虚' : '实'}
                    </button>
                    <button
                      type="button"
                      onClick={() => bookId && removeLink(bookId, link.id)}
                      title="解除双链"
                      className="cursor-pointer opacity-50 hover:opacity-100"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {/* 独立双链复选弹窗（参考白板选要素样式） */}
      <EntityDoubleLinkPickerModal
        open={pickerOpen}
        currentEntity={currentEntity}
        allEntities={allEntities}
        existingPeerIds={existingPeerIds}
        onApply={({ targetIds, direction, relationLabel }) => {
          if (!bookId) return;
          for (const peerId of targetIds) {
            addLink(bookId, {
              sourceEntityId: direction === 'out' ? currentEntity.id : peerId,
              targetEntityId: direction === 'out' ? peerId : currentEntity.id,
              relationLabel,
            });
          }
          showToast(`已建立 ${targetIds.length} 条设定双链并同步至白板`);
        }}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}
