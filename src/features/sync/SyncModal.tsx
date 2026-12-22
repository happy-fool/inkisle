import { useEffect, useMemo, useRef, useState } from 'react';
import { INK_MODAL_INITIAL, INK_MODAL_ANIMATE, INK_MODAL_EXIT, INK_MODAL_TRANSITION } from '@/lib/motion';
import { AnimatePresence, motion } from 'framer-motion';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BookMarked,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  GitCompare,
  History,
  ImageUp,
  KeyRound,
  Laptop,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { QrScannerModal } from '@/features/sync/QrScannerModal';
import {
  formatSyncDiffBrief,
  type SyncChapterAction,
  type SyncDiffReport,
} from '@/lib/syncDiff';
import { countTipTapWords } from '@/lib/wordCount';
import { useBookStore } from '@/stores/bookStore';
import {
  SNAPSHOT_DELTA_OPTIONS,
  SNAPSHOT_INTERVAL_OPTIONS,
  SNAPSHOT_LIMIT_OPTIONS,
  useSnapshotPolicyStore,
} from '@/stores/snapshotPolicyStore';
import { parsePairingCode, useSyncStore } from '@/stores/syncStore';
import { useUiStore } from '@/stores/uiStore';

interface SyncModalProps {
  open: boolean;
  onClose: () => void;
}

function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${min}:${sec}`;
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    const msg = (error as { message: string }).message.trim();
    if (msg) return msg;
  }
  return fallback;
}

function chapterActionBadge(action: SyncChapterAction): {
  label: string;
  bg: string;
  fg: string;
} {
  if (action === 'added') {
    return {
      label: '新增章节',
      bg: 'var(--color-loc-bg)',
      fg: 'var(--color-loc)',
    };
  }
  if (action === 'updated_from_remote') {
    return {
      label: '更新为对端',
      bg: 'var(--color-char-bg)',
      fg: 'var(--color-char)',
    };
  }
  if (action === 'conflict_take_remote') {
    return {
      label: '冲突 · 采用对端并留旧快照',
      bg: 'var(--color-fs-bg)',
      fg: 'var(--color-fs)',
    };
  }
  if (action === 'conflict_keep_local') {
    return {
      label: '冲突 · 保留本机并存对端快照',
      bg: 'var(--color-lore-bg)',
      fg: 'var(--color-lore)',
    };
  }
  return {
    label: '已保护本地非空稿',
    bg: 'var(--color-loc-bg)',
    fg: 'var(--color-loc)',
  };
}

function SyncDiffBody({ report }: { report: SyncDiffReport }) {
  const boardTotal = report.boardNodesDelta + report.boardEdgesDelta;
  const mapTotal = report.mapPinsDelta + report.mapRoutesDelta;
  const statPills: Array<{ label: string; bg: string; fg: string }> = [];
  if (report.entityAdded > 0 || report.entityUpdated > 0) {
    statPills.push({
      label: `设定 ${report.entityAdded > 0 ? `+${report.entityAdded}` : ''}${report.entityAdded > 0 && report.entityUpdated > 0 ? ' / ' : ''}${report.entityUpdated > 0 ? `改${report.entityUpdated}` : ''}`,
      bg: 'var(--color-char-bg)',
      fg: 'var(--color-char)',
    });
  }
  if (report.foreshadowAdded > 0 || report.foreshadowUpdated > 0) {
    statPills.push({
      label: `伏笔 ${report.foreshadowAdded > 0 ? `+${report.foreshadowAdded}` : ''}${report.foreshadowAdded > 0 && report.foreshadowUpdated > 0 ? ' / ' : ''}${report.foreshadowUpdated > 0 ? `改${report.foreshadowUpdated}` : ''}`,
      bg: 'var(--color-fs-bg)',
      fg: 'var(--color-fs)',
    });
  }
  if (boardTotal > 0) {
    statPills.push({
      label: `白板变动 ${boardTotal} 处`,
      bg: 'var(--color-lore-bg)',
      fg: 'var(--color-lore)',
    });
  }
  if (mapTotal > 0) {
    statPills.push({
      label: `地图变动 ${mapTotal} 处`,
      bg: 'var(--color-loc-bg)',
      fg: 'var(--color-loc)',
    });
  }
  if (report.kvKeysUpdated > 0) {
    statPills.push({
      label: `看板/分类/双链 ${report.kvKeysUpdated} 项`,
      bg: 'var(--bg-subtle)',
      fg: 'var(--text-secondary)',
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {report.addedBooks.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {report.addedBooks.map((bk) => (
            <div
              key={bk.bookId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--color-loc)',
              }}
            >
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                <BookMarked
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--color-loc)' }}
                />
                <span style={{ color: 'var(--text-primary)' }}>
                  新增书目《{bk.title}》
                </span>
              </div>
              <span
                className="text-[11px] tabular-nums"
                style={{ color: 'var(--text-secondary)' }}
              >
                {bk.chapterCount} 章 · {bk.totalWords} 字 · {bk.entityCount} 设定
                {bk.foreshadowCount > 0 ? ` · ${bk.foreshadowCount} 伏笔` : ''}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {report.chapterDiffs.length > 0 ? (
        <div className="flex max-h-[150px] flex-col gap-1.5 overflow-y-auto">
          {report.chapterDiffs.map((ch) => {
            const b = chapterActionBadge(ch.action);
            const deltaText =
              ch.wordDelta > 0
                ? `+${ch.wordDelta} 字`
                : ch.wordDelta < 0
                  ? `${ch.wordDelta} 字`
                  : '字数不变';
            return (
              <div
                key={`${ch.bookId}:${ch.chapterId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-2"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="truncate text-[12px] font-medium"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      《{ch.bookTitle}》{ch.chapterTitle}
                    </span>
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                      style={{ backgroundColor: b.bg, color: b.fg }}
                    >
                      {b.label}
                    </span>
                  </div>
                  <div
                    className="mt-0.5 text-[11px] tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    本地 {ch.localWords} 字 → 对端 {ch.remoteWords} 字（
                    <strong style={{ color: 'var(--text-secondary)' }}>
                      {deltaText}
                    </strong>
                    ）
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {statPills.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {statPills.map((p) => (
            <span
              key={p.label}
              className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{ backgroundColor: p.bg, color: p.fg }}
            >
              {p.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SyncModal({ open, onClose }: SyncModalProps) {
  const chapters = useBookStore((state) => state.chapters);
  const activeChapterId = useBookStore((state) => state.activeChapterId);
  const chapterSnapshots = useBookStore((state) => state.chapterSnapshots);
  const createManualSnapshot = useBookStore(
    (state) => state.createManualSnapshot,
  );
  const restoreChapterSnapshot = useBookStore(
    (state) => state.restoreChapterSnapshot,
  );

  const active = useSyncStore((state) => state.active);
  const runtimeMode = useSyncStore((state) => state.runtimeMode);
  const deviceId = useSyncStore((state) => state.deviceId);
  const deviceName = useSyncStore((state) => state.deviceName);
  const localIp = useSyncStore((state) => state.localIp);
  const localIps = useSyncStore((state) => state.localIps);
  const port = useSyncStore((state) => state.port);
  const pairingPin = useSyncStore((state) => state.pairingPin);
  const peers = useSyncStore((state) => state.peers);
  const browserPeerCount = useSyncStore((state) => state.browserPeerCount);
  const logs = useSyncStore((state) => state.logs);
  const autoPushSync = useSyncStore((state) => state.autoPushSync);
  const confirmBeforeMerge = useSyncStore((state) => state.confirmBeforeMerge);
  const pendingSync = useSyncStore((state) => state.pendingSync);
  const recentDiffReports = useSyncStore((state) => state.recentDiffReports);
  const rescanPeers = useSyncStore((state) => state.rescanPeers);
  const refreshPin = useSyncStore((state) => state.refreshPin);
  const appendLog = useSyncStore((state) => state.appendLog);
  const pairWithPeer = useSyncStore((state) => state.pairWithPeer);
  const pairDirect = useSyncStore((state) => state.pairDirect);
  const broadcastNow = useSyncStore((state) => state.broadcastNow);
  const setAutoPushSync = useSyncStore((state) => state.setAutoPushSync);
  const setConfirmBeforeMerge = useSyncStore(
    (state) => state.setConfirmBeforeMerge,
  );
  const confirmPendingSync = useSyncStore((state) => state.confirmPendingSync);
  const dismissPendingSync = useSyncStore((state) => state.dismissPendingSync);

  const snapPolicy = useSnapshotPolicyStore();

  const showToast = useUiStore((state) => state.showToast);

  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [pairingId, setPairingId] = useState<string | null>(null);
  const [pushing, setPushing] = useState(false);
  const [rescanning, setRescanning] = useState(false);
  const [selectedHostIp, setSelectedHostIp] = useState<string>('');
  const [mergingPending, setMergingPending] = useState(false);
  const [snapshotSettingsOpen, setSnapshotSettingsOpen] = useState(false);

  // 二维码生成 & 扫码直连状态
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [directCodeInput, setDirectCodeInput] = useState('');
  const [directConnecting, setDirectConnecting] = useState(false);
  const [directError, setDirectError] = useState<string>('');
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const qrFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeQrHost = useMemo(() => {
    if (selectedHostIp && localIps.includes(selectedHostIp)) {
      return selectedHostIp;
    }
    return localIp;
  }, [selectedHostIp, localIps, localIp]);

  const pairingUri = useMemo(() => {
    if (!activeQrHost || !port) return '';
    return `inkisle://pair?host=${encodeURIComponent(activeQrHost)}&port=${port}&pin=${pairingPin}&name=${encodeURIComponent(deviceName)}`;
  }, [activeQrHost, port, pairingPin, deviceName]);

  useEffect(() => {
    if (!open || runtimeMode !== 'tauri-lan') return;
    if (useSyncStore.getState().peers.length > 0) return;
    void rescanPeers().catch(() => {
      // 忽略打开弹窗时的瞬时扫描异常
    });
  }, [open, runtimeMode, rescanPeers]);

  useEffect(() => {
    if (!open || !pairingUri) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(pairingUri, { width: 176, margin: 2 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, pairingUri]);

  useEffect(() => {
    if (!open) {
      setScannerModalOpen(false);
    }
  }, [open]);

  const handlePairByCode = async (raw: string) => {
    const parsed = parsePairingCode(raw);
    if (!parsed) {
      const msg = '未识别到有效的 InkIsle 配对码（支持二维码、inkisle://pair?... 或 IP#6位PIN）';
      setDirectError(msg);
      showToast(msg);
      return;
    }
    setDirectError('');
    setDirectConnecting(true);
    try {
      await pairDirect(parsed.host, parsed.port, parsed.pin);
      setDirectCodeInput('');
      setDirectError('');
      setScannerModalOpen(false);
      showToast(
        autoPushSync
          ? `已与 ${parsed.host}:${parsed.port} 配对，正在自动双向同步`
          : `已与 ${parsed.host}:${parsed.port} 配对（自动推送已关闭，请按需点击「立即双向合并同步」）`,
      );
    } catch (error) {
      const msg = extractErrorMessage(error, '直连配对失败');
      setDirectError(msg);
      appendLog(`直连 ${parsed.host}:${parsed.port} 失败：${msg}`);
      showToast(msg);
    } finally {
      setDirectConnecting(false);
    }
  };

  const handleDecodeQrImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data) {
          void handlePairByCode(decoded.data);
        } else {
          showToast('未能从图片中识别到配对二维码，请确认画面清晰');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const chapterTitleMap = useMemo(
    () => new Map(chapters.map((c) => [c.id, c.title])),
    [chapters],
  );

  const handlePair = async (targetDeviceId: string) => {
    const enteredPin = (pinInputs[targetDeviceId] ?? '').trim();
    if (enteredPin.length !== 6) {
      showToast('请输入对方设备上显示的 6 位 PIN 配对码');
      return;
    }
    setPairingId(targetDeviceId);
    try {
      await pairWithPeer(targetDeviceId, enteredPin);
      showToast(
        autoPushSync
          ? '配对成功，正在自动双向同步'
          : '配对成功（自动推送已关闭，请按需点击「立即双向合并同步」）',
      );
    } catch (error) {
      const msg = extractErrorMessage(error, 'PIN 配对失败');
      appendLog(`PIN 配对失败：${msg}`);
      showToast(msg);
    } finally {
      setPairingId(null);
    }
  };

  const handleRescan = async () => {
    if (runtimeMode !== 'tauri-lan') return;
    setRescanning(true);
    try {
      const found = await rescanPeers();
      showToast(
        found > 0
          ? `扫描完成，已发现 ${found} 台局域网设备`
          : '全网段与多播扫描完成，暂未发现设备（请确认对端已打开最新版 InkIsle）',
      );
    } catch (error) {
      showToast(extractErrorMessage(error, '重新扫描失败'));
    } finally {
      setRescanning(false);
    }
  };

  const handlePushNow = async () => {
    setPushing(true);
    try {
      const count = await broadcastNow({ requestReply: true });
      if (runtimeMode === 'tauri-lan') {
        showToast(
          count > 0
            ? `${count} 台设备已确认接收，正在合并书架`
            : '没有设备确认接收，请检查连接和同步日志',
        );
      } else {
        showToast('已向同源多标签页推送最新书稿状态');
      }
    } finally {
      setPushing(false);
    }
  };

  const handleCreateSnapshot = async () => {
    if (!activeChapterId) return;
    const snap = await createManualSnapshot(activeChapterId);
    if (snap) {
      showToast('已为当前章节创建本地保护快照');
    }
  };

  const handleRestoreSnapshot = async (snapshotId: string) => {
    const ok = await restoreChapterSnapshot(snapshotId);
    if (ok) {
      showToast('已还原历史快照（还原前版本已自动留存）');
      onClose();
    }
  };

  return (
    <>
    <AnimatePresence propagate>
      {open ? (
        <motion.div
          key="inkisle-sync-modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.13 } }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--backdrop-scrim)' }}
        >
          <motion.div
            initial={INK_MODAL_INITIAL}
            animate={INK_MODAL_ANIMATE}
            exit={INK_MODAL_EXIT}
            transition={INK_MODAL_TRANSITION}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-[580px] overflow-y-auto rounded-[20px] p-4 sm:rounded-[22px] sm:p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  className="font-serif-literary m-0 text-[18px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  局域网自动同步与快照保护中心
                </h3>
                <p
                  className="mt-1 mb-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Local-First 全书架双向安全合并 · 按书目 ID 独立合并绝不覆盖他书 ·
                  正文差异自动留存快照（永不丢稿）
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 待确认同步内容对比预览卡片（收到对端变动时高亮置顶，一目了然） */}
            {pendingSync ? (
              <div
                className="mt-4 rounded-[16px] p-4"
                style={{
                  backgroundColor: 'var(--color-fs-bg)',
                  border: '1.5px solid var(--color-fs)',
                }}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <GitCompare
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--color-fs)' }}
                    />
                    <span
                      className="text-[13.5px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      收到来自「{pendingSync.senderDeviceName}」的同步内容对比
                    </span>
                  </div>
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {formatTimestamp(pendingSync.report.receivedAt)}
                  </span>
                </div>

                <SyncDiffBody report={pendingSync.report} />

                {pendingSync.report.potentialConflicts > 0 ? (
                  <div
                    className="mt-2.5 flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--color-fs)',
                    }}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      检测到 {pendingSync.report.potentialConflicts}{' '}
                      处双端正文差异，合并时将自动把旧稿留存至下方历史快照，永不丢稿。
                    </span>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={mergingPending}
                    onClick={() => dismissPendingSync()}
                    className="cursor-pointer rounded-full px-3.5 py-1.5 text-[12px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    暂不合并
                  </button>
                  <button
                    type="button"
                    disabled={mergingPending}
                    onClick={() => {
                      setMergingPending(true);
                      void confirmPendingSync().finally(() => {
                        setMergingPending(false);
                      });
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-semibold disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {mergingPending ? '正在安全合并…' : '确认安全合并'}
                  </button>
                </div>
              </div>
            ) : null}

            {/* 本机状态与 6 位配对 PIN 码 */}
            <div
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[16px] p-4"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: 'var(--color-loc-bg)',
                    color: 'var(--color-loc)',
                  }}
                >
                  <Wifi className="h-5 w-5" />
                </div>
                <div>
                  <div
                    className="flex items-center gap-2 text-[14px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span>{deviceName}</span>
                    <span
                      className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--color-loc-bg)',
                        color: 'var(--color-loc)',
                      }}
                    >
                      {active
                        ? runtimeMode === 'tauri-lan'
                          ? `四通道发现中 · :${port}`
                          : `同源通道就绪 · ${browserPeerCount} 窗口`
                        : '初始化中'}
                    </span>
                  </div>
                  <div
                    className="mt-0.5 text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    设备标识：{deviceId}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div
                  className="flex items-center gap-1.5 rounded-[10px] px-3 py-1.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                  }}
                  title="其他局域网设备配对本机时输入此 6 位验证码"
                >
                  <KeyRound
                    className="h-3.5 w-3.5"
                    style={{ color: 'var(--color-fs)' }}
                  />
                  <span
                    className="font-mono text-[14px] font-bold tracking-[0.22em]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {pairingPin}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshPin()}
                  title="刷新 6 位配对码"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* 扫码配对与局域网直连（绕过路由器 mDNS 限制，手机/平板一扫即连） */}
            <div
              className="mt-4 rounded-[16px] p-4"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <QrCode
                    className="h-4 w-4 shrink-0"
                    style={{ color: 'var(--color-lore)' }}
                  />
                  扫码配对与局域网直连
                </span>
                {pairingUri ? (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(pairingUri);
                      showToast('已复制本机局域网配对连接码');
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Copy className="h-3 w-3" />
                    复制连接码
                  </button>
                ) : null}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                {/* 本机配对二维码 */}
                <div
                  className="flex shrink-0 flex-col items-center gap-1.5 rounded-[14px] p-2.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="局域网配对二维码"
                      className="h-[132px] w-[132px] rounded-lg"
                    />
                  ) : (
                    <div
                      className="flex h-[132px] w-[132px] flex-col items-center justify-center rounded-lg text-center text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <QrCode className="mb-1 h-6 w-6 opacity-50" />
                      <span>
                        {runtimeMode === 'tauri-lan'
                          ? '正在获取局域网 IP…'
                          : '桌面/安卓端生成'}
                      </span>
                    </div>
                  )}
                  <span
                    className="font-mono text-[10.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {activeQrHost && port ? `${activeQrHost}:${port}` : '同 Wi-Fi 直连'}
                  </span>
                </div>

                {/* 扫码 / 选图 / 粘贴直连操作区 */}
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p
                    className="m-0 text-[11.5px] leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    两台设备连入同一 Wi-Fi 后，用另一台 InkIsle 扫描左侧二维码，即可一键建立双向加密同步（含书稿、设定、多白板、灵感看板与地图）。
                  </p>

                  {runtimeMode === 'tauri-lan' && localIps.length > 1 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className="text-[10.5px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        本机网卡 IP：
                      </span>
                      {localIps.map((ip) => {
                        const isPicked = ip === activeQrHost;
                        return (
                          <button
                            key={ip}
                            type="button"
                            onClick={() => setSelectedHostIp(ip)}
                            className="cursor-pointer rounded-full px-2 py-0.5 font-mono text-[10.5px]"
                            style={{
                              backgroundColor: isPicked
                                ? 'var(--color-loc-bg)'
                                : 'var(--bg-surface)',
                              color: isPicked
                                ? 'var(--color-loc)'
                                : 'var(--text-secondary)',
                              border: isPicked
                                ? '1px solid var(--color-loc)'
                                : '1px solid var(--border-subtle)',
                            }}
                            title="多网卡环境下可切换生成二维码的局域网 IP"
                          >
                            {ip}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setScannerModalOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[10px] px-3 py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      弹窗扫码配对
                    </button>

                    <button
                      type="button"
                      onClick={() => qrFileInputRef.current?.click()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[10px] px-3 py-1.5 text-[12px] font-medium"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <ImageUp className="h-3.5 w-3.5" />
                      相册识别二维码
                    </button>
                    <input
                      ref={qrFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleDecodeQrImage}
                      className="hidden"
                    />
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handlePairByCode(directCodeInput);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={directCodeInput}
                      onChange={(e) => setDirectCodeInput(e.target.value)}
                      placeholder="粘贴配对码或输入 192.168.3.6#6位PIN"
                      className="min-w-0 flex-1 rounded-[10px] px-2.5 py-1.5 text-[12px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="submit"
                      disabled={directConnecting || !directCodeInput.trim()}
                      className="cursor-pointer rounded-[10px] px-3 py-1.5 text-[12px] font-medium disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--color-loc-bg)',
                        color: 'var(--color-loc)',
                      }}
                    >
                      {directConnecting ? '连接中…' : '直连'}
                    </button>
                  </form>
                  {directError ? (
                    <div
                      className="rounded-[10px] px-2.5 py-1.5 text-[11px] leading-relaxed"
                      style={{
                        backgroundColor: 'var(--danger-bg)',
                        color: 'var(--danger-color)',
                      }}
                    >
                      {directError}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* 局域网发现设备区 */}
            <div
              className="mt-4 rounded-[16px] p-4"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <Laptop className="h-4 w-4" />
                  {runtimeMode === 'tauri-lan'
                    ? '同一 Wi-Fi 下发现的 InkIsle 设备'
                    : '浏览器同源多窗口同步通道'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {runtimeMode === 'tauri-lan' ? (
                    <button
                      type="button"
                      disabled={rescanning}
                      onClick={() => void handleRescan()}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-strong)',
                      }}
                      title="向所有本机网卡重新发送 UDP 41720 广播与 mDNS 探测"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${rescanning ? 'animate-spin' : ''}`}
                      />
                      {rescanning ? '扫描中…' : '重新扫描'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      const next = !autoPushSync;
                      setAutoPushSync(next);
                      showToast(
                        next
                          ? '已开启「配对与保存后自动推送同步」'
                          : '已关闭自动推送（仅在你手动点击「立即双向合并同步」时推送）',
                      );
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: autoPushSync
                        ? 'var(--color-loc-bg)'
                        : 'var(--bg-subtle)',
                      color: autoPushSync
                        ? 'var(--color-loc)'
                        : 'var(--text-secondary)',
                    }}
                    title="开启后：配对成功及每次保存书稿时自动推送；关闭后：仅手动点击「立即双向合并同步」时传输"
                  >
                    <Zap className="h-3 w-3" />
                    {autoPushSync ? '自动推送：开' : '自动推送：关'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !confirmBeforeMerge;
                      setConfirmBeforeMerge(next);
                      showToast(
                        next
                          ? '已开启「同步前内容对比确认」'
                          : '已切换为「自动静默合并（保留对比摘要）」',
                      );
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: confirmBeforeMerge
                        ? 'var(--color-lore-bg)'
                        : 'var(--bg-subtle)',
                      color: confirmBeforeMerge
                        ? 'var(--color-lore)'
                        : 'var(--text-secondary)',
                    }}
                    title="开启后，每次收到对端变动时先弹出内容对比预览再决定是否合并"
                  >
                    <GitCompare className="h-3 w-3" />
                    {confirmBeforeMerge ? '合并前对比确认：开' : '自动合并：开'}
                  </button>
                  <button
                    type="button"
                    disabled={pushing}
                    onClick={() => void handlePushNow()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] font-medium disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <Send className="h-3 w-3" />
                    立即双向合并同步
                  </button>
                </div>
              </div>

              {runtimeMode === 'browser-channel' ? (
                <p
                  className="m-0 text-[12px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  当前运行于浏览器预览模式，已自动开启{' '}
                  <code>BroadcastChannel</code> 实时通道（当前在线窗口：
                  <strong>{browserPeerCount}</strong>{' '}
                  台）。新开一个 <code>http://localhost:1420</code>{' '}
                  标签页即可实时体验双向编辑、白板连线同步与冲突快照保护；在
                  Tauri 桌面客户端中将自动启用 Rust <code>mdns-sd</code> +
                  WebSocket 跨设备局域网发现。
                </p>
              ) : peers.length === 0 ? (
                <div
                  className="flex flex-col items-center gap-1.5 py-4 text-center text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <div>
                    正在通过 <code>TCP /24 网段主动扫描</code>、<code>UDP 组播/广播 (41720)</code>{' '}
                    与 <code>mDNS</code> 发现同一局域网设备…
                  </div>
                  <div className="max-w-[460px] text-[11px] leading-relaxed opacity-85">
                    若对端刚打开应用，点击右上角「重新扫描」可在约 1.5 秒内主动扫通全网段（仿 LocalSend，绕过路由器组播拦截）；若仍失败请检查电脑防火墙是否放行当前版本 InkIsle。
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {peers.map((peer) => (
                    <div
                      key={peer.deviceId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-2.5"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div>
                        <div
                          className="text-[13px] font-medium"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {peer.deviceName}
                        </div>
                        <div
                          className="text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {peer.host}:{peer.port}
                        </div>
                      </div>

                      {peer.paired ? (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--color-loc-bg)',
                            color: 'var(--color-loc)',
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          已信任配对
                        </span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={6}
                            value={pinInputs[peer.deviceId] ?? ''}
                            onChange={(e) =>
                              setPinInputs((prev) => ({
                                ...prev,
                                [peer.deviceId]: e.target.value.replace(
                                  /\D/g,
                                  '',
                                ),
                              }))
                            }
                            placeholder="6 位 PIN"
                            className="w-[88px] rounded-lg px-2 py-1 text-center font-mono text-[12px] outline-none"
                            style={{
                              backgroundColor: 'var(--bg-base)',
                              border: '1px solid var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <button
                            type="button"
                            disabled={pairingId === peer.deviceId}
                            onClick={() => void handlePair(peer.deviceId)}
                            className="cursor-pointer rounded-lg px-2.5 py-1 text-[12px] font-medium"
                            style={{
                              backgroundColor: 'var(--color-fs)',
                              color: 'var(--bg-surface)',
                            }}
                          >
                            {pairingId === peer.deviceId ? '验证中…' : '配对'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 最近一次同步内容对比摘要 */}
            {recentDiffReports.length > 0 ? (
              <div
                className="mt-4 rounded-[16px] p-4"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <GitCompare
                      className="h-4 w-4"
                      style={{ color: 'var(--color-char)' }}
                    />
                    最近同步内容对比（来自「{recentDiffReports[0]!.senderDeviceName}」）
                  </span>
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {formatTimestamp(
                      recentDiffReports[0]!.appliedAt ??
                        recentDiffReports[0]!.receivedAt,
                    )}
                  </span>
                </div>
                <SyncDiffBody report={recentDiffReports[0]!} />
                {recentDiffReports.length > 1 ? (
                  <div
                    className="mt-2.5 flex flex-col gap-1 pt-2 text-[11px]"
                    style={{
                      borderTop: '1px dashed var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {recentDiffReports.slice(1, 4).map((r) => (
                      <div key={r.id} className="truncate">
                        {formatTimestamp(r.appliedAt ?? r.receivedAt)} ·{' '}
                        {r.senderDeviceName}：{formatSyncDiffBrief(r)}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* 冲突与历史快照保护区 (chapter_snapshots) */}
            <div
              className="mt-4 rounded-[16px] p-4"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <ShieldCheck
                    className="h-4 w-4"
                    style={{ color: 'var(--color-fs)' }}
                  />
                  冲突与历史快照保护（{chapterSnapshots.length} 份）
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSnapshotSettingsOpen((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: snapshotSettingsOpen
                        ? 'var(--text-primary)'
                        : snapPolicy.enabled
                          ? 'var(--color-loc-bg)'
                          : 'var(--bg-subtle)',
                      color: snapshotSettingsOpen
                        ? 'var(--bg-surface)'
                        : snapPolicy.enabled
                          ? 'var(--color-loc)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    <Settings2 className="h-3 w-3" />
                    {snapPolicy.enabled
                      ? `自动快照：每 ${snapPolicy.intervalMinutes} 分`
                      : '自动快照：关'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateSnapshot()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <History className="h-3 w-3" />+ 手动留存当前章快照
                  </button>
                </div>
              </div>

              {/* 可展开：自动快照保存策略设置面板 */}
              {snapshotSettingsOpen ? (
                <div
                  className="mb-3 flex flex-col gap-2.5 rounded-[14px] p-3 text-[11.5px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      定时自动快照保护
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !snapPolicy.enabled;
                        snapPolicy.updatePolicy({ enabled: next });
                        showToast(
                          next ? '已开启定时自动快照' : '已关闭定时自动快照',
                        );
                      }}
                      className="cursor-pointer rounded-full px-3 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: snapPolicy.enabled
                          ? 'var(--color-loc-bg)'
                          : 'var(--bg-subtle)',
                        color: snapPolicy.enabled
                          ? 'var(--color-loc)'
                          : 'var(--text-muted)',
                      }}
                    >
                      {snapPolicy.enabled ? '已开启' : '已关闭'}
                    </button>
                  </div>

                  {snapPolicy.enabled ? (
                    <>
                      <div className="flex flex-col gap-1">
                        <span style={{ color: 'var(--text-muted)' }}>
                          自动快照间隔（仅在有文字变动时生成，护盘不空刷）
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {SNAPSHOT_INTERVAL_OPTIONS.map((opt) => {
                            const active =
                              snapPolicy.intervalMinutes === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  snapPolicy.updatePolicy({
                                    intervalMinutes: opt.value,
                                  })
                                }
                                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium"
                                style={{
                                  backgroundColor: active
                                    ? 'var(--text-primary)'
                                    : 'var(--bg-base)',
                                  color: active
                                    ? 'var(--bg-surface)'
                                    : 'var(--text-secondary)',
                                  border: '1px solid var(--border-subtle)',
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <span style={{ color: 'var(--text-muted)' }}>
                          最小字数变动阈值
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {SNAPSHOT_DELTA_OPTIONS.map((opt) => {
                            const active = snapPolicy.minWordDelta === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  snapPolicy.updatePolicy({
                                    minWordDelta: opt.value,
                                  })
                                }
                                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium"
                                style={{
                                  backgroundColor: active
                                    ? 'var(--text-primary)'
                                    : 'var(--bg-base)',
                                  color: active
                                    ? 'var(--bg-surface)'
                                    : 'var(--text-secondary)',
                                  border: '1px solid var(--border-subtle)',
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <span style={{ color: 'var(--text-muted)' }}>
                          单书最多保留份数（超出仅淘汰最旧自动快照，保留手动与冲突快照）
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {SNAPSHOT_LIMIT_OPTIONS.map((opt) => {
                            const active =
                              snapPolicy.maxSnapshotsPerBook === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  snapPolicy.updatePolicy({
                                    maxSnapshotsPerBook: opt.value,
                                  })
                                }
                                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium"
                                style={{
                                  backgroundColor: active
                                    ? 'var(--text-primary)'
                                    : 'var(--bg-base)',
                                  color: active
                                    ? 'var(--bg-surface)'
                                    : 'var(--text-secondary)',
                                  border: '1px solid var(--border-subtle)',
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div
                        className="flex items-center justify-between gap-2 pt-1.5"
                        style={{ borderTop: '1px dashed var(--border-subtle)' }}
                      >
                        <span style={{ color: 'var(--text-secondary)' }}>
                          切换章节时，若当前章达变动阈值自动留存一份
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            snapPolicy.updatePolicy({
                              snapshotOnChapterSwitch:
                                !snapPolicy.snapshotOnChapterSwitch,
                            })
                          }
                          className="shrink-0 cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: snapPolicy.snapshotOnChapterSwitch
                              ? 'var(--color-loc-bg)'
                              : 'var(--bg-subtle)',
                            color: snapPolicy.snapshotOnChapterSwitch
                              ? 'var(--color-loc)'
                              : 'var(--text-muted)',
                          }}
                        >
                          {snapPolicy.snapshotOnChapterSwitch ? '开启' : '关闭'}
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}

              {chapterSnapshots.length === 0 ? (
                <p
                  className="m-0 text-[12px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  尚无冲突快照。若双端离线同时修改同一章节正文，系统会自动保留新稿并将旧稿存档于此供比对还原。
                </p>
              ) : (
                <div className="flex max-h-[140px] flex-col gap-1.5 overflow-y-auto">
                  {chapterSnapshots.map((snap) => {
                    const chTitle =
                      chapterTitleMap.get(snap.chapterId) ?? '未知章节';
                    const words = countTipTapWords(snap.contentJson);
                    const badge =
                      snap.reason === 'sync_conflict'
                        ? {
                            label: '同步冲突保护',
                            bg: 'var(--color-fs-bg)',
                            fg: 'var(--color-fs)',
                          }
                        : snap.reason === 'manual'
                          ? {
                              label: '手动快照',
                              bg: 'var(--color-char-bg)',
                              fg: 'var(--color-char)',
                            }
                          : {
                              label: '自动快照',
                              bg: 'var(--color-loc-bg)',
                              fg: 'var(--color-loc)',
                            };

                    return (
                      <div
                        key={snap.id}
                        className="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                              style={{
                                backgroundColor: badge.bg,
                                color: badge.fg,
                              }}
                            >
                              {badge.label}
                            </span>
                            <span
                              className="truncate text-[12px] font-medium"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {chTitle}
                            </span>
                          </div>
                          <div
                            className="mt-0.5 text-[11px]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {formatTimestamp(snap.createdAt)} · {words} 字
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRestoreSnapshot(snap.id)}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <RotateCcw className="h-3 w-3" />
                          还原
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 同步活动日志 */}
            <div className="mt-4">
              <div
                className="mb-1.5 text-[11px] font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                同步活动日志
              </div>
              <div
                className="flex max-h-[96px] flex-col gap-1 overflow-y-auto rounded-[12px] px-3 py-2.5 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {logs.map((entry, idx) => (
                  <div key={`${idx}-${entry}`}>{entry}</div>
                ))}
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
    <QrScannerModal
      open={open && scannerModalOpen}
      onClose={() => setScannerModalOpen(false)}
      onDecoded={(raw) => void handlePairByCode(raw)}
      onPickGalleryImage={() => qrFileInputRef.current?.click()}
    />
    </>
  );
}
