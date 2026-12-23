import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Flag,
  LayoutGrid,
  Pencil,
  Plus,
  Trash2,
  Check,
} from 'lucide-react';
import {
  makeStageItemKey,
  useBoardStageStore,
  type StageEvolutionEntry,
  type StoryStage,
} from '@/stores/boardStageStore';
import { DEFAULT_BOARD, useMultiBoardStore } from '@/stores/multiBoardStore';
import { useUiStore } from '@/stores/uiStore';

interface EntityStageEvolutionPanelProps {
  bookId: string;
  entityId: string;
  baseSummary: string;
  stages: StoryStage[];
}

export function EntityStageEvolutionPanel({
  bookId,
  entityId,
  baseSummary,
  stages,
}: EntityStageEvolutionPanelProps) {
  const byBookId = useBoardStageStore((s) => s.byBookId);
  const setItemStageEvolution = useBoardStageStore(
    (s) => s.setItemStageEvolution,
  );
  const removeItemStageEvolution = useBoardStageStore(
    (s) => s.removeItemStageEvolution,
  );
  const toggleItemStageLinkedBoard = useBoardStageStore(
    (s) => s.toggleItemStageLinkedBoard,
  );
  const multiBoardByBook = useMultiBoardStore((s) => s.byBookId);
  const jumpToWhiteboard = useUiStore((s) => s.jumpToWhiteboard);
  const showToast = useUiStore((s) => s.showToast);

  const boards = useMemo(
    () => multiBoardByBook[bookId]?.boards ?? [DEFAULT_BOARD],
    [multiBoardByBook, bookId],
  );
  const boardById = useMemo(
    () => new Map(boards.map((b) => [b.id, b])),
    [boards],
  );

  const itemKey = makeStageItemKey('entity', entityId);
  const bookStageData = byBookId[bookId];
  const rawEvolutions = bookStageData?.itemStageEvolutions?.[itemKey];
  const rawLegacyNotes = bookStageData?.itemStageNotes?.[itemKey];
  const stageBoardIdsMap = bookStageData?.stageBoardIds ?? {};

  // 按阶段顺序整理已记录的变化节点（兼容旧版 itemStageNotes + 白板关联）
  const recordedStages = useMemo(() => {
    return stages
      .map((stage, idx) => {
        const evo = rawEvolutions?.[stage.id];
        const legacyNote = rawLegacyNotes?.[stage.id]?.trim() ?? '';
        const status = evo?.status?.trim() ?? '';
        const roleOverride = evo?.roleOverride?.trim() ?? '';
        const note = evo?.note?.trim() || legacyNote;
        const linkedBoardIds = (evo?.linkedBoardIds ?? []).filter((bid) =>
          boardById.has(bid),
        );
        const stageLevelBoards = (stageBoardIdsMap[stage.id] ?? []).filter(
          (bid) => boardById.has(bid) && !linkedBoardIds.includes(bid),
        );
        const hasContent = Boolean(
          status || roleOverride || note || linkedBoardIds.length > 0,
        );
        return {
          stage,
          idx,
          entry: { status, roleOverride, note, linkedBoardIds },
          stageLevelBoards,
          hasContent,
        };
      })
      .filter((row) => row.hasContent);
  }, [stages, rawEvolutions, rawLegacyNotes, boardById, stageBoardIdsMap]);

  const recordedStageIdSet = useMemo(
    () => new Set(recordedStages.map((r) => r.stage.id)),
    [recordedStages],
  );
  const unrecordedStages = useMemo(
    () => stages.filter((st) => !recordedStageIdSet.has(st.id)),
    [stages, recordedStageIdSet],
  );

  const [expanded, setExpanded] = useState<boolean>(
    () => recordedStages.length > 0,
  );
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState('');
  const [roleDraft, setRoleDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [boardsDraft, setBoardsDraft] = useState<string[]>([]);
  const [boardPickerStageId, setBoardPickerStageId] = useState<string | null>(
    null,
  );

  // 切换实体时重置编辑态：有记录默认展开，无记录默认折叠保持页面清爽
  useEffect(() => {
    setEditingStageId(null);
    setBoardPickerStageId(null);
    setExpanded(recordedStages.length > 0);
  }, [entityId]); // eslint-disable-line react-hooks/exhaustive-deps

  const openEditorForStage = (stageId: string, existing?: StageEvolutionEntry) => {
    setExpanded(true);
    setEditingStageId(stageId);
    setStatusDraft(existing?.status ?? '');
    setRoleDraft(existing?.roleOverride ?? '');
    setNoteDraft(existing?.note ?? '');
    setBoardsDraft(existing?.linkedBoardIds ?? []);
  };

  const commitEditor = (stageId: string) => {
    setItemStageEvolution(bookId, itemKey, stageId, {
      status: statusDraft,
      roleOverride: roleDraft,
      note: noteDraft,
      linkedBoardIds: boardsDraft,
    });
    setEditingStageId(null);
  };

  const toggleDraftBoard = (boardId: string) => {
    setBoardsDraft((prev) =>
      prev.includes(boardId)
        ? prev.filter((id) => id !== boardId)
        : [...prev, boardId],
    );
  };

  const handleJumpBoard = (boardId: string) => {
    const board = boardById.get(boardId);
    jumpToWhiteboard(boardId, entityId);
    if (board) {
      showToast(`已跳转至白板「${board.name}」`);
    }
  };

  const editingStageObj = editingStageId
    ? stages.find((s) => s.id === editingStageId) ?? null
    : null;
  const isEditingNewStage =
    Boolean(editingStageId) && !recordedStageIdSet.has(editingStageId!);

  return (
    <div
      className="flex flex-col rounded-[14px]"
      style={{
        backgroundColor: 'var(--bg-base)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      {/* 极简可折叠顶栏：未记录任何变化时仅占一行，零视觉负担 */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          {expanded ? (
            <ChevronDown
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--text-muted)' }}
            />
          ) : (
            <ChevronRight
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--text-muted)' }}
            />
          )}
          <Flag
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: 'var(--color-stage)' }}
          />
          <span
            className="text-[12px] font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            阶段演变时间线
          </span>
          <span
            className="truncate text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {recordedStages.length > 0
              ? `已记录 ${recordedStages.length} 个阶段变化 · 自动联动写作与白板`
              : '人物/地点随剧情阶段变化时可按需记录'}
          </span>
        </button>

        {unrecordedStages.length > 0 && !editingStageId ? (
          <button
            type="button"
            onClick={() => openEditorForStage(unrecordedStages[0]!.id)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
            style={{
              backgroundColor: 'var(--color-stage-bg)',
              color: 'var(--color-stage)',
            }}
          >
            <Plus className="h-3 w-3" />
            记录变化
          </button>
        ) : null}
      </div>

      {/* 展开内容区：只显示已有变化或正在编辑的阶段节点 */}
      {expanded ? (
        <div
          className="flex flex-col gap-2.5 px-3.5 pt-1 pb-3.5"
          style={{ borderTop: '1px dashed var(--border-subtle)' }}
        >
          {recordedStages.length === 0 && !isEditingNewStage ? (
            <p
              className="m-0 py-1 text-[11.5px] leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              未记录的阶段会自动继承上一阶段（或基础定位「
              {baseSummary || '未填写'}」），只需为发生转折的阶段添加快照即可。
            </p>
          ) : null}

          {/* 纵向演变时间线 */}
          <div className="relative flex flex-col gap-2 pl-4">
            {recordedStages.length + (isEditingNewStage ? 1 : 0) > 0 ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 bottom-3 left-[5px] w-px"
                style={{ backgroundColor: 'var(--border-strong)' }}
              />
            ) : null}

            {recordedStages.map(({ stage, idx, entry, stageLevelBoards }) => {
              const isEditing = editingStageId === stage.id;
              const isPickingBoard = boardPickerStageId === stage.id;
              return (
                <div key={stage.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute top-3 -left-[14px] h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: 'var(--color-stage)',
                      boxShadow: '0 0 0 2px var(--bg-base)',
                    }}
                  />
                  <div
                    className="rounded-[12px] px-3 py-2.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: `1px solid ${
                        isEditing ? 'var(--color-stage)' : 'var(--border-subtle)'
                      }`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums"
                          style={{
                            backgroundColor: 'var(--color-stage-bg)',
                            color: 'var(--color-stage)',
                          }}
                        >
                          S{String(idx + 1).padStart(2, '0')} · {stage.name}
                        </span>
                        {!isEditing && entry.status ? (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                            style={{
                              backgroundColor: 'var(--color-fs-bg)',
                              color: 'var(--color-fs)',
                            }}
                          >
                            {entry.status}
                          </span>
                        ) : null}
                      </div>

                      {!isEditing ? (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openEditorForStage(stage.id, entry)}
                            title="编辑本阶段状态"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--bg-subtle)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              removeItemStageEvolution(bookId, itemKey, stage.id)
                            }
                            title="清除本阶段变化（恢复继承）"
                            className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-[var(--danger-bg)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {isEditing ? (
                      <div className="mt-2.5 flex flex-col gap-2">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            autoFocus
                            value={statusDraft}
                            onChange={(e) => setStatusDraft(e.target.value)}
                            placeholder="状态徽章（如：筑基内门 / 重伤 / 已沦陷）"
                            className="rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                            style={{
                              backgroundColor: 'var(--bg-base)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <input
                            type="text"
                            value={roleDraft}
                            onChange={(e) => setRoleDraft(e.target.value)}
                            placeholder="本阶段定位覆写（留空则沿用原定位）"
                            className="rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                            style={{
                              backgroundColor: 'var(--bg-base)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="本阶段发生的变化、新获能力/物品、身份或地貌转折…"
                          className="w-full resize-none rounded-lg px-2.5 py-1.5 text-[12px] leading-relaxed outline-none"
                          style={{
                            backgroundColor: 'var(--bg-base)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        {boards.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="inline-flex items-center gap-1 text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <LayoutGrid className="h-3 w-3" />
                              关联白板：
                            </span>
                            {boards.map((b) => {
                              const picked = boardsDraft.includes(b.id);
                              return (
                                <button
                                  key={b.id}
                                  type="button"
                                  onClick={() => toggleDraftBoard(b.id)}
                                  className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors"
                                  style={{
                                    backgroundColor: picked
                                      ? 'var(--color-lore-bg)'
                                      : 'var(--bg-base)',
                                    color: picked
                                      ? 'var(--color-lore)'
                                      : 'var(--text-secondary)',
                                    border: `1px solid ${
                                      picked
                                        ? 'var(--color-lore)'
                                        : 'var(--border-subtle)'
                                    }`,
                                  }}
                                >
                                  {picked ? '✓ ' : '+ '}
                                  {b.name}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingStageId(null)}
                            className="cursor-pointer rounded-full px-2.5 py-1 text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => commitEditor(stage.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--text-primary)',
                              color: 'var(--bg-surface)',
                            }}
                          >
                            <Check className="h-3 w-3" />
                            确定
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-1.5 flex flex-col gap-1.5">
                        {entry.roleOverride ? (
                          <div
                            className="text-[12px] font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            阶段定位：{entry.roleOverride}
                          </div>
                        ) : null}
                        {entry.note ? (
                          <p
                            className="m-0 text-[12px] leading-relaxed whitespace-pre-wrap"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {entry.note}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {(entry.linkedBoardIds ?? []).map((bid) => {
                            const b = boardById.get(bid);
                            if (!b) return null;
                            return (
                              <button
                                key={bid}
                                type="button"
                                onClick={() => handleJumpBoard(bid)}
                                title={`点击跳转至白板「${b.name}」并定位该实体`}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85"
                                style={{
                                  backgroundColor: 'var(--color-lore-bg)',
                                  color: 'var(--color-lore)',
                                }}
                              >
                                <LayoutGrid className="h-3 w-3" />
                                <span>{b.name}</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            );
                          })}
                          {stageLevelBoards.map((bid) => {
                            const b = boardById.get(bid);
                            if (!b) return null;
                            return (
                              <button
                                key={`stage-b-${bid}`}
                                type="button"
                                onClick={() => handleJumpBoard(bid)}
                                title={`阶段「${stage.name}」关联的白板，点击跳转`}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition-opacity hover:opacity-85"
                                style={{
                                  backgroundColor: 'var(--bg-subtle)',
                                  color: 'var(--text-secondary)',
                                  border: '1px dashed var(--border-strong)',
                                }}
                              >
                                <LayoutGrid className="h-2.5 w-2.5" />
                                <span>{b.name}</span>
                                <ArrowUpRight className="h-2.5 w-2.5" />
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() =>
                              setBoardPickerStageId((prev) =>
                                prev === stage.id ? null : stage.id,
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-2 py-0.5 text-[10.5px] transition-colors hover:bg-[var(--bg-subtle)]"
                            style={{
                              color: 'var(--text-muted)',
                              border: '1px dashed var(--border-strong)',
                            }}
                          >
                            <Plus className="h-2.5 w-2.5" />
                            关联白板
                          </button>
                        </div>
                        {isPickingBoard ? (
                          <div
                            className="mt-1 flex flex-wrap gap-1.5 rounded-[10px] p-2"
                            style={{
                              backgroundColor: 'var(--bg-base)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            {boards.map((b) => {
                              const linked = (entry.linkedBoardIds ?? []).includes(
                                b.id,
                              );
                              return (
                                <button
                                  key={b.id}
                                  type="button"
                                  onClick={() =>
                                    toggleItemStageLinkedBoard(
                                      bookId,
                                      itemKey,
                                      stage.id,
                                      b.id,
                                    )
                                  }
                                  className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                                  style={{
                                    backgroundColor: linked
                                      ? 'var(--color-lore-bg)'
                                      : 'var(--bg-surface)',
                                    color: linked
                                      ? 'var(--color-lore)'
                                      : 'var(--text-secondary)',
                                    border: `1px solid ${
                                      linked
                                        ? 'var(--color-lore)'
                                        : 'var(--border-subtle)'
                                    }`,
                                  }}
                                >
                                  {linked ? '✓ ' : '+ '}
                                  {b.name}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* 正在新增的新阶段快照编辑卡 */}
            {isEditingNewStage && editingStageObj ? (
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="absolute top-3 -left-[14px] h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: 'var(--color-stage)',
                    boxShadow: '0 0 0 2px var(--bg-base)',
                  }}
                />
                <div
                  className="rounded-[12px] px-3 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--color-stage)',
                  }}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold"
                      style={{
                        backgroundColor: 'var(--color-stage-bg)',
                        color: 'var(--color-stage)',
                      }}
                    >
                      新增变化 · {editingStageObj.name}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        autoFocus
                        value={statusDraft}
                        onChange={(e) => setStatusDraft(e.target.value)}
                        placeholder="状态徽章（如：筑基内门 / 重伤 / 已沦陷）"
                        className="rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-base)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <input
                        type="text"
                        value={roleDraft}
                        onChange={(e) => setRoleDraft(e.target.value)}
                        placeholder="本阶段定位覆写（留空则沿用原定位）"
                        className="rounded-lg px-2.5 py-1.5 text-[12px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-base)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="本阶段发生的变化、新获能力/物品、身份或地貌转折…"
                      className="w-full resize-none rounded-lg px-2.5 py-1.5 text-[12px] leading-relaxed outline-none"
                      style={{
                        backgroundColor: 'var(--bg-base)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    {boards.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="inline-flex items-center gap-1 text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <LayoutGrid className="h-3 w-3" />
                          关联白板：
                        </span>
                        {boards.map((b) => {
                          const picked = boardsDraft.includes(b.id);
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => toggleDraftBoard(b.id)}
                              className="cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors"
                              style={{
                                backgroundColor: picked
                                  ? 'var(--color-lore-bg)'
                                  : 'var(--bg-base)',
                                color: picked
                                  ? 'var(--color-lore)'
                                  : 'var(--text-secondary)',
                                border: `1px solid ${
                                  picked
                                    ? 'var(--color-lore)'
                                    : 'var(--border-subtle)'
                                }`,
                              }}
                            >
                              {picked ? '✓ ' : '+ '}
                              {b.name}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingStageId(null)}
                        className="cursor-pointer rounded-full px-2.5 py-1 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => commitEditor(editingStageObj.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--text-primary)',
                          color: 'var(--bg-surface)',
                        }}
                      >
                        <Check className="h-3 w-3" />
                        保存变化
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          {/* 快捷为其余阶段添加变化节点 */}
          {unrecordedStages.length > 0 && !editingStageId ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span
                className="text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                添加阶段快照：
              </span>
              {unrecordedStages.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => openEditorForStage(st.id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-subtle)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px dashed var(--border-strong)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Plus className="h-2.5 w-2.5" />
                  {st.name}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
