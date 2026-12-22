import { useEffect, useMemo, useRef, useState } from 'react';
import { INK_MODAL_INITIAL, INK_MODAL_ANIMATE, INK_MODAL_EXIT, INK_MODAL_TRANSITION } from '@/lib/motion';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookMarked,
  Check,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { getThemeOption } from '@/app/themes';
import { useBookStore } from '@/stores/bookStore';
import { useUiStore } from '@/stores/uiStore';
import type { BookSummary } from '@/types/schema';

interface BookshelfModalProps {
  open: boolean;
  onClose: () => void;
  onBeforeSwitchBook: () => Promise<boolean>;
}

const BOOK_ORDER_KEY = 'inkisle_bookshelf_order_v1';

function loadSavedOrder(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BOOK_ORDER_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveBookOrder(ids: string[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(BOOK_ORDER_KEY, JSON.stringify(ids));
}

function formatDateLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function BookshelfModal({
  open,
  onClose,
  onBeforeSwitchBook,
}: BookshelfModalProps) {
  const currentBook = useBookStore((state) => state.book);
  const booksList = useBookStore((state) => state.booksList);
  const refreshBooksList = useBookStore((state) => state.refreshBooksList);
  const switchBook = useBookStore((state) => state.switchBook);
  const createBook = useBookStore((state) => state.createBook);
  const updateBookMeta = useBookStore((state) => state.updateBookMeta);
  const deleteBook = useBookStore((state) => state.deleteBook);
  const showToast = useUiStore((state) => state.showToast);

  const [orderIds, setOrderIds] = useState<string[]>(() => loadSavedOrder());
  const [formMode, setFormMode] = useState<'none' | 'create' | 'edit'>('none');
  const [titleInput, setTitleInput] = useState('');
  const [subtitleInput, setSubtitleInput] = useState('');
  const [goalInput, setGoalInput] = useState('2000');

  // 平滑指针拖拽排序状态（避免浏览器原生拖影闪烁）
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const cardElMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragOriginRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    void refreshBooksList();
    setFormMode('none');
  }, [open, refreshBooksList]);

  const orderedBooks: BookSummary[] = useMemo(() => {
    const rank = new Map(orderIds.map((id, idx) => [id, idx]));
    return [...booksList].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [booksList, orderIds]);

  const orderedIdsRef = useRef<string[]>([]);
  orderedIdsRef.current = orderedBooks.map((b) => b.id);

  // 全局指针移动与抬起监听：平滑实时重排书架卡片
  useEffect(() => {
    if (!draggingId) return;

    const handlePointerMove = (event: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin) return;

      const dx = event.clientX - origin.startX;
      const dy = event.clientY - origin.startY;
      if (Math.hypot(dx, dy) > 4) {
        origin.moved = true;
      }
      setDragOffset({ x: dx, y: dy });

      // 检测指针悬停的目标书卡并实时弹簧交换位置
      const ids = orderedIdsRef.current;
      const fromIdx = ids.indexOf(origin.id);
      if (fromIdx < 0) return;

      for (let i = 0; i < ids.length; i += 1) {
        const candidateId = ids[i];
        if (!candidateId || candidateId === origin.id) continue;
        const el = cardElMapRef.current.get(candidateId);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (
          event.clientX >= rect.left + 12 &&
          event.clientX <= rect.right - 12 &&
          event.clientY >= rect.top + 12 &&
          event.clientY <= rect.bottom - 12
        ) {
          const next = [...ids];
          next.splice(fromIdx, 1);
          next.splice(i, 0, origin.id);
          setOrderIds(next);
          saveBookOrder(next);
          // 同步校正拖拽偏移原点，保证卡片紧跟鼠标不跳动
          origin.startX = event.clientX;
          origin.startY = event.clientY;
          setDragOffset({ x: 0, y: 0 });
          break;
        }
      }
    };

    const handlePointerUp = () => {
      setDraggingId(null);
      setDragOffset({ x: 0, y: 0 });
      setTimeout(() => {
        dragOriginRef.current = null;
      }, 60);
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (dragOriginRef.current) {
        event.preventDefault();
      }
    };

    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [draggingId]);

  const startCardDrag = (event: React.PointerEvent, bookId: string) => {
    event.stopPropagation();
    event.preventDefault();
    dragOriginRef.current = {
      id: bookId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    setDraggingId(bookId);
    setDragOffset({ x: 0, y: 0 });
  };

  const handleOpenBook = async (target: BookSummary) => {
    if (dragOriginRef.current?.moved) return;
    if (target.id === currentBook?.id) {
      onClose();
      return;
    }
    if (!(await onBeforeSwitchBook())) return;
    await switchBook(target.id);
    onClose();
    showToast(`已翻开作品《${target.title}》`);
  };

  const handleCreateSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!titleInput.trim()) {
      showToast('请输入新作品书名');
      return;
    }
    if (!(await onBeforeSwitchBook())) return;
    const created = await createBook({
      title: titleInput.trim(),
      subtitle: subtitleInput.trim(),
      dailyWordGoal: Number(goalInput) || 2000,
    });
    if (created) {
      const nextOrder = [created.id, ...orderedIdsRef.current];
      setOrderIds(nextOrder);
      saveBookOrder(nextOrder);
      setFormMode('none');
      onClose();
      showToast(`已新建作品《${created.title}》`);
    }
  };

  const handleEditSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!titleInput.trim()) return;
    await updateBookMeta({
      title: titleInput.trim(),
      subtitle: subtitleInput.trim(),
      dailyWordGoal: Number(goalInput) || 2000,
    });
    setFormMode('none');
    showToast('当前作品信息已更新');
  };

  const handleDeleteBook = async (
    event: React.MouseEvent,
    target: BookSummary,
  ) => {
    event.stopPropagation();
    if (booksList.length <= 1) {
      showToast('书架中至少保留一部作品');
      return;
    }
    const ok = await deleteBook(target.id);
    if (ok) {
      showToast(`已移出作品《${target.title}》`);
    }
  };

  return (
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          key="inkisle-bookshelf-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.13 } }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-[840px] flex-col overflow-hidden rounded-[22px] p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* 顶栏 */}
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <BookMarked
                    className="h-5 w-5"
                    style={{ color: 'var(--color-fs)' }}
                  />
                  <h2
                    className="font-serif-literary m-0 text-[20px] font-semibold tracking-[0.03em]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    墨屿书房 · 本地书架
                  </h2>
                  <span
                    className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {orderedBooks.length} 部作品
                  </span>
                </div>
                <p
                  className="mt-1 mb-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  按住书卡左上角把手可丝滑拖拽排序，点击封面即切换创作空间；全部作品均本地离线持久化。
                </p>
              </div>

              <div className="flex items-center gap-2">
                {currentBook && formMode === 'none' ? (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      setTitleInput(currentBook.title);
                      setSubtitleInput(currentBook.subtitle);
                      setGoalInput(String(currentBook.dailyWordGoal));
                      setFormMode('edit');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    编辑当前作品
                  </motion.button>
                ) : null}

                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* 新建 / 编辑作品内联抽屉表单 */}
            <AnimatePresence initial={false}>
              {formMode !== 'none' ? (
                <motion.form
                  key="bookshelf-inline-form"
                  initial={{ height: 0, opacity: 0, marginBottom: 0 }}
                  animate={{ height: 'auto', opacity: 1, marginBottom: 18 }}
                  exit={{ height: 0, opacity: 0, marginBottom: 0 }}
                  transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                  onSubmit={(e) =>
                    void (formMode === 'create'
                      ? handleCreateSubmit(e)
                      : handleEditSubmit(e))
                  }
                  className="overflow-hidden rounded-[16px]"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
                    <input
                      type="text"
                      autoFocus
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      placeholder="作品书名（如：白雾城纪事）"
                      className="rounded-[10px] px-3 py-2 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <input
                      type="text"
                      value={subtitleInput}
                      onChange={(e) => setSubtitleInput(e.target.value)}
                      placeholder="副标题或一句话梗概"
                      className="rounded-[10px] px-3 py-2 text-[13px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={200}
                        max={50000}
                        step={200}
                        value={goalInput}
                        onChange={(e) => setGoalInput(e.target.value)}
                        title="每日目标字数"
                        className="w-[96px] rounded-[10px] px-2.5 py-2 text-right text-[13px] tabular-nums outline-none"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setFormMode('none')}
                        className="cursor-pointer rounded-lg px-2.5 py-2 text-[12px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        className="flex-1 cursor-pointer rounded-[10px] px-3 py-2 text-[12px] font-medium"
                        style={{
                          backgroundColor: 'var(--text-primary)',
                          color: 'var(--bg-surface)',
                        }}
                      >
                        {formMode === 'create' ? '创建新书' : '保存'}
                      </button>
                    </div>
                  </div>
                </motion.form>
              ) : null}
            </AnimatePresence>

            {/* 书籍封面网格（丝滑弹簧拖拽重排） */}
            <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto pr-1 pb-2 sm:grid-cols-2 lg:grid-cols-3">
              {orderedBooks.map((item) => {
                const isActive = item.id === currentBook?.id;
                const isDragging = draggingId === item.id;
                const themeOpt = getThemeOption(item.theme);

                return (
                  <motion.div
                    key={item.id}
                    layout
                    transition={{
                      layout: { type: 'spring', stiffness: 440, damping: 32 },
                    }}
                    ref={(el) => {
                      if (el) cardElMapRef.current.set(item.id, el);
                      else cardElMapRef.current.delete(item.id);
                    }}
                    animate={
                      isDragging
                        ? {
                            x: dragOffset.x,
                            y: dragOffset.y,
                            scale: 1.04,
                            rotate: -0.9,
                            zIndex: 40,
                          }
                        : {
                            x: 0,
                            y: 0,
                            scale: 1,
                            rotate: 0,
                            zIndex: 1,
                          }
                    }
                    whileHover={isDragging ? undefined : { y: -4 }}
                    onClick={() => void handleOpenBook(item)}
                    className="group relative flex min-h-[196px] cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] py-4 pr-4 pl-6 select-none"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: `1.5px solid ${
                        isActive
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)'
                      }`,
                      boxShadow: isDragging
                        ? 'var(--shadow-lg)'
                        : isActive
                          ? 'var(--shadow-md)'
                          : 'var(--shadow-sm)',
                    }}
                  >
                    {/* 书脊文艺色条（映射该书所用主题色） */}
                    <div
                      className="absolute top-0 bottom-0 left-0 w-[9px]"
                      style={{
                        backgroundColor: themeOpt.preview.loc,
                        opacity: 0.78,
                      }}
                    />

                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onPointerDown={(e) => startCardDrag(e, item.id)}
                          title="按住拖动调整书架排序"
                          className="inline-flex h-8 w-8 touch-none cursor-grab items-center justify-center rounded-lg transition-colors active:cursor-grabbing"
                          style={{
                            touchAction: 'none',
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <GripVertical className="h-3.5 w-3.5" />
                        </button>

                        <div className="flex items-center gap-1.5">
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--bg-subtle)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {themeOpt.label}
                          </span>
                          {isActive ? (
                            <span
                              className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--text-primary)',
                                color: 'var(--bg-surface)',
                              }}
                            >
                              <Check className="h-2.5 w-2.5" />
                              在写
                            </span>
                          ) : null}
                          {orderedBooks.length > 1 ? (
                            <button
                              type="button"
                              onClick={(e) => void handleDeleteBook(e, item)}
                              title="移出书架"
                              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md opacity-0 transition-opacity group-hover:opacity-100"
                              style={{ color: 'var(--danger-color)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <h3
                        className="font-serif-literary m-0 line-clamp-2 text-[18px] font-semibold leading-snug"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        《{item.title}》
                      </h3>
                      <p
                        className="mt-1.5 mb-0 line-clamp-2 text-[12px] leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.subtitle || '点击翻开稿纸，继续书写你的世界。'}
                      </p>
                    </div>

                    <div
                      className="mt-4 flex items-center justify-between pt-3 text-[11px] tabular-nums"
                      style={{
                        borderTop: '1px dashed var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span>
                        {item.chapterCount} 章 ·{' '}
                        {item.totalWords.toLocaleString()} 字
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        {formatDateLabel(item.updatedAt)}
                      </span>
                    </div>
                  </motion.div>
                );
              })}

              {/* 新增作品封面卡片 */}
              <motion.button
                type="button"
                whileHover={{ y: -3, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                onClick={() => {
                  setTitleInput('');
                  setSubtitleInput('');
                  setGoalInput('2000');
                  setFormMode('create');
                }}
                className="flex min-h-[196px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[22px] p-5 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1.5px dashed var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <Plus className="h-5 w-5" />
                </div>
                <span className="font-serif-literary text-[14px] font-semibold">
                  执笔新书
                </span>
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  新建独立世界观、大纲与书稿工程
                </span>
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
