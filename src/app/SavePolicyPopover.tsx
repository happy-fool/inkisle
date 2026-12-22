import { useEffect, useRef, useState } from 'react';
import { Check, HardDrive, History, Save } from 'lucide-react';
import { useBookStore } from '@/stores/bookStore';
import {
  getSavePolicyOption,
  SAVE_POLICY_OPTIONS,
  useSavePolicyStore,
} from '@/stores/savePolicyStore';
import { useSnapshotPolicyStore } from '@/stores/snapshotPolicyStore';
import { useUiStore } from '@/stores/uiStore';

interface SavePolicyPopoverProps {
  onManualSave: () => void;
}

export function SavePolicyPopover({ onManualSave }: SavePolicyPopoverProps) {
  const saveStatus = useBookStore((s) => s.saveStatus);
  const policyId = useSavePolicyStore((s) => s.policyId);
  const setPolicyId = useSavePolicyStore((s) => s.setPolicyId);
  const snapEnabled = useSnapshotPolicyStore((s) => s.enabled);
  const snapInterval = useSnapshotPolicyStore((s) => s.intervalMinutes);
  const snapDelta = useSnapshotPolicyStore((s) => s.minWordDelta);
  const updateSnapshotPolicy = useSnapshotPolicyStore((s) => s.updatePolicy);
  const setSyncModalOpen = useUiStore((s) => s.setSyncModalOpen);
  const showToast = useUiStore((s) => s.showToast);

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const activePolicy = getSavePolicyOption(policyId);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const dotColor =
    saveStatus === 'error'
      ? 'var(--danger-color)'
      : saveStatus === 'dirty'
        ? 'var(--color-fs)'
        : 'var(--color-loc)';

  const statusText =
    saveStatus === 'error'
      ? '保存失败'
      : saveStatus === 'dirty'
        ? policyId === 'manual'
          ? '未保存'
          : '待落盘'
        : '已保存';

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={`保存策略：${activePolicy.label}（点击切换护盘策略或立即保存）`}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11.5px] whitespace-nowrap transition-colors"
        style={{
          backgroundColor: open ? 'var(--bg-hover)' : 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          color:
            saveStatus === 'error'
              ? 'var(--danger-color)'
              : 'var(--text-muted)',
        }}
      >
        <span
          className="h-[6.5px] w-[6.5px] shrink-0 rounded-full transition-colors duration-300"
          style={{ backgroundColor: dotColor }}
        />
        <span>{statusText}</span>
        <span
          className="hidden opacity-65 xl:inline"
          style={{ color: 'var(--text-muted)' }}
        >
          · {activePolicy.shortLabel}
        </span>
      </button>

      {open ? (
        <div
          className="absolute top-full left-0 z-50 mt-2 w-[300px] rounded-[18px] p-3.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <HardDrive
                className="h-3.5 w-3.5"
                style={{ color: 'var(--color-loc)' }}
              />
              <span
                className="text-[12.5px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                本地落盘与 SSD 护盘策略
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onManualSave();
                setOpen(false);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              <Save className="h-3 w-3" />
              立即保存
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            {SAVE_POLICY_OPTIONS.map((opt) => {
              const selected = opt.id === policyId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPolicyId(opt.id);
                    showToast(`已切换保存策略：${opt.label}`);
                    setOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors"
                  style={{
                    backgroundColor: selected
                      ? 'var(--color-loc-bg)'
                      : 'var(--bg-base)',
                    border: selected
                      ? '1px solid var(--color-loc)'
                      : '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="text-[12px] font-medium"
                      style={{
                        color: selected
                          ? 'var(--color-loc)'
                          : 'var(--text-primary)',
                      }}
                    >
                      {opt.label}
                    </div>
                    <div
                      className="mt-0.5 text-[11px] leading-snug"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {opt.desc}
                    </div>
                  </div>
                  {selected ? (
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: 'var(--color-loc)' }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
          <div
            className="mt-2.5 flex items-center justify-between gap-2 pt-2.5"
            style={{ borderTop: '1px dashed var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => {
                const next = !snapEnabled;
                updateSnapshotPolicy({ enabled: next });
                showToast(
                  next
                    ? `已开启自动快照（每 ${snapInterval} 分钟）`
                    : '已关闭定时自动快照',
                );
              }}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left text-[11.5px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <History
                className="h-3.5 w-3.5 shrink-0"
                style={{
                  color: snapEnabled ? 'var(--color-fs)' : 'var(--text-muted)',
                }}
              />
              <span className="truncate">
                {snapEnabled
                  ? `自动快照：每 ${snapInterval} 分钟${snapDelta > 0 ? ` · ≥${snapDelta}字` : ''}`
                  : '自动快照：已关闭（点击开启）'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setSyncModalOpen(true);
              }}
              className="shrink-0 cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              设置
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
