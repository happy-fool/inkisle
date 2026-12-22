import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Compass,
  Landmark,
  MapPin as MapPinIcon,
  Mountain,
  Plus,
  Search,
  Unlink,
  X,
} from 'lucide-react';
import { InkEmptyIllustration } from '@/app/InkEmptyIllustration';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { useBookStore } from '@/stores/bookStore';
import { useUiStore } from '@/stores/uiStore';
import type { MapPin } from '@/types/schema';

interface LocationPickerModalProps {
  open: boolean;
  chapterTitle: string;
  selectedPinId: string | null;
  onSelect: (pinId: string | null) => void;
  onClose: () => void;
}

type PinTypeFilter = 'all' | MapPin['pinType'];

const PIN_TYPE_META: Record<
  MapPin['pinType'],
  { label: string; icon: React.ReactNode }
> = {
  city: { label: '城镇', icon: <Compass className="h-3.5 w-3.5" /> },
  landmark: { label: '地标', icon: <Landmark className="h-3.5 w-3.5" /> },
  region: { label: '区域', icon: <Mountain className="h-3.5 w-3.5" /> },
};

export function LocationPickerModal({
  open,
  chapterTitle,
  selectedPinId,
  onSelect,
  onClose,
}: LocationPickerModalProps) {
  const mapPins = useBookStore((state) => state.mapPins);
  const chapters = useBookStore((state) => state.chapters);
  const createEntity = useBookStore((state) => state.createEntity);
  const createMapPin = useBookStore((state) => state.createMapPin);
  const showToast = useUiStore((state) => state.showToast);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<PinTypeFilter>('all');
  const [creating, setCreating] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newPinType, setNewPinType] = useState<MapPin['pinType']>('city');
  const [newDesc, setNewDesc] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setTypeFilter('all');
    setCreating(false);
    setNewLabel('');
    setNewDesc('');

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const pinUsageCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ch of chapters) {
      if (ch.primaryPinId) {
        counts.set(ch.primaryPinId, (counts.get(ch.primaryPinId) ?? 0) + 1);
      }
    }
    return counts;
  }, [chapters]);

  const filteredPins = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mapPins.filter((pin) => {
      if (typeFilter !== 'all' && pin.pinType !== typeFilter) return false;
      if (!q) return true;
      return (
        pin.label.toLowerCase().includes(q) ||
        pin.description.toLowerCase().includes(q)
      );
    });
  }, [mapPins, query, typeFilter]);

  const handleQuickCreatePin = async (event: React.FormEvent) => {
    event.preventDefault();
    const label = newLabel.trim();
    if (!label || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const entity = await createEntity({
        kind: 'location',
        name: label,
        summary: newDesc.trim() || '由大纲快速创建的场景地点',
      });
      // 在地图中心附近错开落点，避免重叠
      const idx = mapPins.length;
      const x = 260 + ((idx * 173) % 680);
      const y = 180 + ((idx * 127) % 380);
      const pin = await createMapPin({
        label,
        x,
        y,
        entityId: entity?.id ?? null,
        pinType: newPinType,
        description: newDesc.trim(),
      });
      if (pin) {
        onSelect(pin.id);
        showToast(`已新建地点图钉「${pin.label}」并绑定到本章`);
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="inkisle-location-picker-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="选择章节主发生地"
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[84vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[22px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* 顶栏 */}
            <div
              className="flex items-start justify-between gap-3 px-6 pt-5 pb-4"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full"
                    style={{
                      backgroundColor: 'var(--color-loc-bg)',
                      color: 'var(--color-loc)',
                    }}
                  >
                    <MapPinIcon className="h-3.5 w-3.5" />
                  </span>
                  <h3
                    className="font-serif-literary m-0 text-[17px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    选择主发生地
                  </h3>
                </div>
                <p
                  className="mt-1 mb-0 truncate text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  为「{chapterTitle || '当前章节'}」绑定世界地图坐标，实时同步地图轨迹推演
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭弹窗"
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 搜索与类型筛选 */}
            <div className="flex flex-col gap-2.5 px-6 pt-4 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="flex min-w-[200px] flex-1 items-center gap-2 rounded-full px-3.5 py-2"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <Search
                    className="h-3.5 w-3.5 shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="text"
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索地点名称或风物描述…"
                    className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
                    style={{ color: 'var(--text-primary)' }}
                  />
                  {query ? (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="cursor-pointer opacity-60 hover:opacity-100"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={() => setCreating((prev) => !prev)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-2 text-[12px] font-medium transition-colors"
                  style={{
                    backgroundColor: creating
                      ? 'var(--text-primary)'
                      : 'var(--color-loc-bg)',
                    color: creating ? 'var(--bg-surface)' : 'var(--color-loc)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  新建地点
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `全部 (${mapPins.length})` },
                      { id: 'city', label: '城镇' },
                      { id: 'landmark', label: '地标' },
                      { id: 'region', label: '区域' },
                    ] as const
                  ).map((tab) => {
                    const active = typeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setTypeFilter(tab.id)}
                        className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors"
                        style={{
                          backgroundColor: active
                            ? 'var(--text-primary)'
                            : 'var(--bg-subtle)',
                          color: active
                            ? 'var(--bg-surface)'
                            : 'var(--text-secondary)',
                        }}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {selectedPinId ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(null);
                      onClose();
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--danger-bg)',
                      color: 'var(--danger-color)',
                    }}
                  >
                    <Unlink className="h-3 w-3" />
                    取消绑定地点
                  </button>
                ) : null}
              </div>

              {/* 快速新建地点表单 */}
              <AnimatePresence initial={false}>
                {creating ? (
                  <motion.form
                    key="quick-create-pin-form"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22 }}
                    onSubmit={(e) => void handleQuickCreatePin(e)}
                    className="overflow-hidden rounded-[16px]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    <div className="flex flex-col gap-2.5 p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={newLabel}
                          onChange={(e) => setNewLabel(e.target.value)}
                          placeholder="输入新地点名称（如：白霜渡口）"
                          className="min-w-[160px] flex-1 rounded-[10px] px-3 py-1.5 text-[13px] outline-none"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <div className="flex items-center gap-1">
                          {(['city', 'landmark', 'region'] as const).map((pt) => {
                            const active = newPinType === pt;
                            return (
                              <button
                                key={pt}
                                type="button"
                                onClick={() => setNewPinType(pt)}
                                className="cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium"
                                style={{
                                  backgroundColor: active
                                    ? 'var(--color-loc-bg)'
                                    : 'var(--bg-surface)',
                                  color: active
                                    ? 'var(--color-loc)'
                                    : 'var(--text-secondary)',
                                  border: `1px solid ${active ? 'var(--color-loc)' : 'var(--border-subtle)'}`,
                                }}
                              >
                                {PIN_TYPE_META[pt].label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newDesc}
                          onChange={(e) => setNewDesc(e.target.value)}
                          placeholder="一句话地貌或氛围简介（选填）"
                          className="min-w-0 flex-1 rounded-[10px] px-3 py-1.5 text-[12px] outline-none"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        />
                        <button
                          type="submit"
                          disabled={!newLabel.trim() || isSubmitting}
                          className="shrink-0 cursor-pointer rounded-[10px] px-3.5 py-1.5 text-[12px] font-medium disabled:opacity-45"
                          style={{
                            backgroundColor: 'var(--text-primary)',
                            color: 'var(--bg-surface)',
                          }}
                        >
                          创建并绑定
                        </button>
                      </div>
                    </div>
                  </motion.form>
                ) : null}
              </AnimatePresence>
            </div>

            {/* 地点卡片网格 */}
            <div className="flex-1 overflow-y-auto px-6 pt-1 pb-6">
              {filteredPins.length === 0 ? (
                <div
                  className="flex flex-col items-center justify-center rounded-[16px] px-4 py-12 text-center"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px dashed var(--border-strong)',
                  }}
                >
                  <InkEmptyIllustration
                    variant="location"
                    className="mb-2 h-14 w-16"
                  />
                  <p
                    className="m-0 text-[13px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    未找到匹配的地图地点
                  </p>
                  <p
                    className="mt-1 mb-0 text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    点击右上角「新建地点」即可快速落点并同步至世界地图
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {filteredPins.map((pin) => {
                    const isSelected = pin.id === selectedPinId;
                    const meta = PIN_TYPE_META[pin.pinType];
                    const usedCount = pinUsageCount.get(pin.id) ?? 0;

                    return (
                      <motion.button
                        key={pin.id}
                        type="button"
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.985 }}
                        onClick={() => {
                          onSelect(pin.id);
                          onClose();
                        }}
                        className="flex cursor-pointer flex-col items-start gap-2 rounded-[16px] p-3.5 text-left transition-colors"
                        style={{
                          backgroundColor: isSelected
                            ? 'var(--color-loc-bg)'
                            : 'var(--bg-base)',
                          border: `1.5px solid ${
                            isSelected
                              ? 'var(--color-loc)'
                              : 'var(--border-subtle)'
                          }`,
                          boxShadow: isSelected ? 'var(--shadow-sm)' : 'none',
                        }}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px]"
                              style={{
                                backgroundColor: isSelected
                                  ? 'var(--color-loc)'
                                  : 'var(--bg-surface)',
                                color: isSelected
                                  ? 'var(--bg-surface)'
                                  : 'var(--color-loc)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              {meta.icon}
                            </span>
                            <span
                              className="font-serif-literary truncate text-[14px] font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {pin.label}
                            </span>
                          </div>
                          {isSelected ? (
                            <span
                              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                              style={{
                                backgroundColor: 'var(--color-loc)',
                                color: 'var(--bg-surface)',
                              }}
                            >
                              <Check className="h-3 w-3" />
                            </span>
                          ) : (
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[11px]"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {meta.label}
                            </span>
                          )}
                        </div>

                        <p
                          className="m-0 line-clamp-2 text-[12px] leading-relaxed"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {pin.description || '暂无风物简介，可在世界地图中补充。'}
                        </p>

                        <div
                          className="mt-auto flex w-full items-center justify-between pt-1 text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span>
                            坐标 ({pin.x}, {pin.y})
                          </span>
                          <span>
                            {usedCount > 0 ? `已关联 ${usedCount} 章` : '尚未关联章节'}
                          </span>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
