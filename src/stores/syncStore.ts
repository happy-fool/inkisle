import { invoke } from '@tauri-apps/api/core';
import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { readKvSync, writeKv } from '@/db/kvBridge';
import { inkRepository } from '@/db/repository';
import { getDeviceId, isTauriRuntime } from '@/lib/device';
import {
  computeSyncDiffReport,
  formatSyncDiffBrief,
  type SyncDiffReport,
} from '@/lib/syncDiff';
import { useBoardStageStore } from '@/stores/boardStageStore';
import { useBookStore } from '@/stores/bookStore';
import { useCodexMetaStore } from '@/stores/codexMetaStore';
import { useEntityLinkStore } from '@/stores/entityLinkStore';
import { useInspirationBoardStore } from '@/stores/inspirationBoardStore';
import { DRAWING_STORAGE_KEY, flushPendingMapDrawing, useMapDrawingStore } from '@/stores/mapDrawingStore';
import { useMultiBoardStore } from '@/stores/multiBoardStore';
import { useMultiMapStore } from '@/stores/multiMapStore';
import { useUiStore } from '@/stores/uiStore';
import type { BookWorkspaceData } from '@/types/schema';

const SYNCED_KV_KEYS: ReadonlyArray<string> = [
  'inkisle_multi_boards_v1',
  'inkisle_inspiration_boards_v1',
  'inkisle_multi_maps_v1',
  DRAWING_STORAGE_KEY,
  'inkisle_codex_meta_v1',
  'inkisle_entity_links_v1',
  'inkisle_board_stages_v1',
];

function collectKvBundle(): Record<string, unknown> {
  flushPendingMapDrawing();
  const bundle: Record<string, unknown> = {};
  for (const key of SYNCED_KV_KEYS) {
    const val = readKvSync<unknown>(key, null);
    if (val !== null) bundle[key] = val;
  }
  return bundle;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function mergeArrayById(localArr: unknown[], incArr: unknown[]): unknown[] {
  const hasIds =
    localArr.every((x) => isPlainRecord(x) && typeof x.id === 'string') &&
    incArr.every((x) => isPlainRecord(x) && typeof x.id === 'string');
  if (!hasIds) {
    // 非 id 对象数组（如 string[]）：去重并集，绝不丢本地项
    const out: unknown[] = [...localArr];
    const seen = new Set(localArr.map((x) => JSON.stringify(x)));
    for (const item of incArr) {
      const k = JSON.stringify(item);
      if (!seen.has(k)) {
        seen.add(k);
        out.push(item);
      }
    }
    return out;
  }
  const map = new Map<string, Record<string, unknown>>();
  for (const item of localArr as Array<Record<string, unknown>>) {
    map.set(String(item.id), item);
  }
  for (const item of incArr as Array<Record<string, unknown>>) {
    const id = String(item.id);
    const prev = map.get(id);
    if (!prev) {
      map.set(id, item);
    } else {
      const prevTs = typeof prev.updatedAt === 'number' ? prev.updatedAt : 0;
      const incTs = typeof item.updatedAt === 'number' ? item.updatedAt : 0;
      if (incTs > prevTs) {
        map.set(id, item);
      }
    }
  }
  return Array.from(map.values());
}

/**
 * 递归非破坏性合并 KV 对象（按 bookId / scopeKey 独立合并，绝不用空白默认值覆盖已有数据）
 */
function mergeKvValue(localVal: unknown, incVal: unknown): unknown {
  if (incVal === null || incVal === undefined) return localVal;
  if (localVal === null || localVal === undefined) return incVal;

  if (Array.isArray(localVal) && Array.isArray(incVal)) {
    if (incVal.length === 0) return localVal;
    if (localVal.length === 0) return incVal;
    return mergeArrayById(localVal, incVal);
  }

  if (isPlainRecord(localVal) && isPlainRecord(incVal)) {
    const out: Record<string, unknown> = { ...localVal };
    for (const [k, v] of Object.entries(incVal)) {
      if (!(k in out) || out[k] === undefined || out[k] === null) {
        out[k] = v;
      } else {
        out[k] = mergeKvValue(out[k], v);
      }
    }
    return out;
  }

  // 基础类型：保留已有非空值或取传入值
  if (typeof localVal === 'string' && typeof incVal === 'string') {
    return incVal.trim() ? incVal : localVal;
  }
  return incVal;
}

async function applyIncomingKvBundle(
  bundle: Record<string, unknown>,
): Promise<void> {
  flushPendingMapDrawing();
  let applied = false;
  for (const key of SYNCED_KV_KEYS) {
    if (!(key in bundle) || bundle[key] === null || bundle[key] === undefined) {
      continue;
    }
    const localVal = readKvSync<unknown>(key, null);
    const merged = mergeKvValue(localVal, bundle[key]);
    writeKv(key, merged, 0);
    applied = true;
  }
  if (applied) {
    await Promise.all([
      useBoardStageStore.getState().hydrateFromSqlite(),
      useCodexMetaStore.getState().hydrateFromSqlite(),
      useEntityLinkStore.getState().hydrateFromSqlite(),
      useMultiBoardStore.getState().hydrateFromSqlite(),
      useMultiMapStore.getState().hydrateFromSqlite(),
      useMapDrawingStore.getState().hydrateFromSqlite(),
      useInspirationBoardStore.getState().hydrateFromSqlite(),
    ]);
  }
}

interface SyncEnvelopeV2 {
  schemaVersion: 2;
  books: BookWorkspaceData[];
  __kvBundle?: Record<string, unknown>;
  requestReply?: boolean;
}

function extractIncomingBooks(
  raw: unknown,
): {
  books: BookWorkspaceData[];
  kvBundle?: Record<string, unknown>;
  requestReply: boolean;
} {
  if (!isPlainRecord(raw)) {
    return { books: [], requestReply: false };
  }
  const kvBundle = isPlainRecord(raw.__kvBundle) ? raw.__kvBundle : undefined;
  const requestReply = raw.requestReply === true;
  if (raw.schemaVersion === 2 && Array.isArray(raw.books)) {
    return {
      books: raw.books as BookWorkspaceData[],
      kvBundle,
      requestReply,
    };
  }
  // 兼容旧版 V1 单书数据包
  if (isPlainRecord(raw.book) && typeof raw.book.id === 'string') {
    return {
      books: [raw as unknown as BookWorkspaceData],
      kvBundle,
      requestReply,
    };
  }
  return { books: [], kvBundle, requestReply };
}

async function collectAllBooksForSync(): Promise<BookWorkspaceData[]> {
  const activeSnap = useBookStore.getState().exportWorkspaceSnapshot();
  const dbBooks = await inkRepository.loadAllWorkspaces();
  const map = new Map<string, BookWorkspaceData>();
  for (const ws of dbBooks) {
    map.set(ws.book.id, ws);
  }
  if (activeSnap) {
    map.set(activeSnap.book.id, activeSnap);
  }
  return Array.from(map.values());
}

export function parsePairingCode(
  raw: string,
): { host: string; port: number; pin: string } | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.startsWith('inkisle://pair')) {
    try {
      const url = new URL(text);
      const host = url.searchParams.get('host')?.trim() ?? '';
      const port = Number(url.searchParams.get('port') ?? '0');
      const pin = url.searchParams.get('pin')?.trim() ?? '';
      if (host && Number.isInteger(port) && port > 0 && pin.length === 6) {
        return { host, port, pin };
      }
    } catch {
      return null;
    }
  }
  // 兼容简洁格式：192.168.3.6:41721#PIN 或 192.168.3.6:41721 6位PIN
  const matchWithPort = text.match(/^([\w.-]+):(\d{2,5})[#\s|@]+(\d{6})$/);
  if (matchWithPort) {
    const port = Number(matchWithPort[2]);
    if (port > 0 && port <= 65535) {
      return { host: matchWithPort[1]!, port, pin: matchWithPort[3]! };
    }
  }
  // 兼容极简格式：192.168.3.6#6位PIN 或 192.168.3.6 6位PIN（默认端口 41721）
  const matchShort = text.match(/^(\d{1,3}(?:\.\d{1,3}){3})[#\s|@]+(\d{6})$/);
  if (matchShort) {
    return { host: matchShort[1]!, port: 41721, pin: matchShort[2]! };
  }
  return null;
}

export interface LanPeer {
  deviceId: string;
  deviceName: string;
  host: string;
  port: number;
  protocolVersion: number;
  fingerprint: string;
  paired: boolean;
  lastSeenAt: number;
}

interface LanSyncStatusSnapshot {
  active: boolean;
  deviceId: string;
  deviceName: string;
  localIp: string;
  localIps?: string[];
  port: number;
  pairingPin: string;
  peers: LanPeer[];
  pairedCount: number;
  logs: string[];
}

interface IncomingDeltaPayload {
  senderDeviceId: string;
  senderDeviceName: string;
  sentAt: number;
  workspaceJson: string;
}

type BrowserSyncMsg =
  | { type: 'hello'; senderId: string }
  | { type: 'pong'; senderId: string }
  | {
      type: 'delta';
      senderId: string;
      sentAt: number;
      workspace: BookWorkspaceData;
    };

const CHANNEL_NAME = 'inkisle_lan_sync_v1';
const CONFIRM_BEFORE_MERGE_KEY = 'inkisle_sync_confirm_v1';
const AUTO_PUSH_SYNC_KEY = 'inkisle_sync_auto_push_v1';

function readConfirmBeforeMerge(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = window.localStorage.getItem(CONFIRM_BEFORE_MERGE_KEY);
  return raw === null ? true : raw === '1';
}

function readAutoPushSync(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = window.localStorage.getItem(AUTO_PUSH_SYNC_KEY);
  return raw === null ? true : raw === '1';
}

export interface PendingSyncBatch {
  id: string;
  senderDeviceName: string;
  report: SyncDiffReport;
  incomingBooks: BookWorkspaceData[];
  kvBundle?: Record<string, unknown>;
}

let started = false;
let unsubscribeBook: (() => void) | undefined;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pushDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let browserChannel: BroadcastChannel | null = null;
let applyingRemote = false;
const knownBrowserPeers = new Set<string>();

function makeLocalPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

interface SyncState {
  active: boolean;
  runtimeMode: 'tauri-lan' | 'browser-channel';
  deviceId: string;
  deviceName: string;
  localIp: string;
  localIps: string[];
  port: number;
  pairingPin: string;
  peers: LanPeer[];
  pairedCount: number;
  browserPeerCount: number;
  lastSyncAt: number;
  logs: string[];
  autoPushSync: boolean;
  confirmBeforeMerge: boolean;
  pendingSync: PendingSyncBatch | null;
  recentDiffReports: SyncDiffReport[];

  initSyncEngine: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  rescanPeers: () => Promise<number>;
  refreshPin: () => Promise<void>;
  pairWithPeer: (deviceId: string, pin: string) => Promise<void>;
  pairDirect: (host: string, port: number, pin: string) => Promise<void>;
  broadcastNow: (options?: { requestReply?: boolean }) => Promise<number>;
  setAutoPushSync: (enabled: boolean) => void;
  setConfirmBeforeMerge: (enabled: boolean) => void;
  confirmPendingSync: () => Promise<void>;
  dismissPendingSync: () => void;
  appendLog: (message: string) => void;
}

export const useSyncStore = create<SyncState>()(
  immer((set, get) => ({
    active: false,
    runtimeMode: isTauriRuntime() ? 'tauri-lan' : 'browser-channel',
    deviceId: getDeviceId(),
    deviceName: isTauriRuntime() ? 'InkIsle Desktop' : '墨屿浏览器工作台',
    localIp: '',
    localIps: [],
    port: 0,
    pairingPin: makeLocalPin(),
    peers: [],
    pairedCount: 0,
    browserPeerCount: 1,
    lastSyncAt: 0,
    logs: [`[${nowTimeLabel()}] 同步引擎准备就绪（多书目安全合并模式）`],
    autoPushSync: readAutoPushSync(),
    confirmBeforeMerge: readConfirmBeforeMerge(),
    pendingSync: null,
    recentDiffReports: [],

    setAutoPushSync: (enabled) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(AUTO_PUSH_SYNC_KEY, enabled ? '1' : '0');
      }
      set((state) => {
        state.autoPushSync = enabled;
      });
    },

    setConfirmBeforeMerge: (enabled) => {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          CONFIRM_BEFORE_MERGE_KEY,
          enabled ? '1' : '0',
        );
      }
      set((state) => {
        state.confirmBeforeMerge = enabled;
      });
    },

    dismissPendingSync: () => {
      const cur = get().pendingSync;
      set((state) => {
        state.pendingSync = null;
      });
      if (cur) {
        get().appendLog(`已暂缓合并来自「${cur.senderDeviceName}」的同步变动`);
      }
    },

    confirmPendingSync: async () => {
      const batch = get().pendingSync;
      if (!batch) return;
      applyingRemote = true;
      try {
        if (batch.kvBundle) {
          await applyIncomingKvBundle(batch.kvBundle);
        }
        const result = await useBookStore
          .getState()
          .mergeIncomingSyncBooks(batch.incomingBooks, get().lastSyncAt);
        const appliedReport: SyncDiffReport = {
          ...batch.report,
          appliedAt: Date.now(),
          potentialConflicts: Math.max(
            batch.report.potentialConflicts,
            result.conflictsCreated,
          ),
        };
        set((state) => {
          state.pendingSync = null;
          state.lastSyncAt = Date.now();
          state.recentDiffReports.unshift(appliedReport);
          if (state.recentDiffReports.length > 8) {
            state.recentDiffReports.length = 8;
          }
        });
        const brief = formatSyncDiffBrief(appliedReport);
        get().appendLog(`已确认合并「${batch.senderDeviceName}」：${brief}`);
        useUiStore
          .getState()
          .showToast(`同步合并完成（${batch.senderDeviceName}）：${brief}`);
      } finally {
        applyingRemote = false;
      }
    },

    appendLog: (message) => {
      set((state) => {
        state.logs.unshift(`[${nowTimeLabel()}] ${message}`);
        if (state.logs.length > 24) {
          state.logs.length = 24;
        }
      });
    },

    refreshStatus: async () => {
      if (!isTauriRuntime()) return;
      try {
        const snap = await invoke<LanSyncStatusSnapshot>('lan_sync_status');
        set((state) => {
          state.active = snap.active;
          state.deviceId = snap.deviceId;
          state.deviceName = snap.deviceName;
          state.localIp = snap.localIp || state.localIp;
          state.localIps =
            snap.localIps && snap.localIps.length > 0
              ? snap.localIps
              : snap.localIp
                ? [snap.localIp]
                : state.localIps;
          state.port = snap.port;
          state.pairingPin = snap.pairingPin;
          state.peers = snap.peers;
          state.pairedCount = snap.pairedCount;
          if (snap.logs.length > 0) {
            state.logs = snap.logs;
          }
        });
      } catch {
        // 忽略瞬时轮询错误
      }
    },

    rescanPeers: async () => {
      if (!isTauriRuntime()) return 0;
      const snap = await invoke<LanSyncStatusSnapshot>('lan_sync_rescan');
      set((state) => {
        state.active = snap.active;
        state.deviceId = snap.deviceId;
        state.deviceName = snap.deviceName;
        state.localIp = snap.localIp || state.localIp;
        state.localIps =
          snap.localIps && snap.localIps.length > 0
            ? snap.localIps
            : snap.localIp
              ? [snap.localIp]
              : state.localIps;
        state.port = snap.port;
        state.pairingPin = snap.pairingPin;
        state.peers = snap.peers;
        state.pairedCount = snap.pairedCount;
        if (snap.logs.length > 0) {
          state.logs = snap.logs;
        }
      });
      return snap.peers.length;
    },

    refreshPin: async () => {
      if (isTauriRuntime()) {
        const nextPin = await invoke<string>('lan_sync_refresh_pin');
        set((state) => {
          state.pairingPin = nextPin;
        });
        await get().refreshStatus();
        return;
      }

      const nextPin = makeLocalPin();
      set((state) => {
        state.pairingPin = nextPin;
      });
      get().appendLog('已刷新 6 位配对验证码');
    },

    pairWithPeer: async (deviceId, pin) => {
      if (!isTauriRuntime()) {
        get().appendLog('纯浏览器模式已默认启用同源多标签页实时同步');
        return;
      }
      const snap = await invoke<LanSyncStatusSnapshot>('lan_sync_pair_peer', {
        deviceId,
        pin,
      });
      set((state) => {
        state.active = snap.active;
        state.localIp = snap.localIp || state.localIp;
        state.peers = snap.peers;
        state.pairedCount = snap.pairedCount;
        state.logs = snap.logs;
      });
      if (get().autoPushSync) {
        await get().broadcastNow({ requestReply: true });
      }
    },

    pairDirect: async (host, port, pin) => {
      if (!isTauriRuntime()) {
        throw new Error('扫码局域网直连需在 InkIsle 桌面端或安卓端使用');
      }
      const snap = await invoke<LanSyncStatusSnapshot>('lan_sync_pair_direct', {
        host,
        port,
        pin,
      });
      set((state) => {
        state.active = snap.active;
        state.localIp = snap.localIp || state.localIp;
        state.peers = snap.peers;
        state.pairedCount = snap.pairedCount;
        state.logs = snap.logs;
      });
      if (get().autoPushSync) {
        await get().broadcastNow({ requestReply: true });
      }
    },

    broadcastNow: async (options) => {
      const allBooks = await collectAllBooksForSync();
      if (allBooks.length === 0) return 0;

      if (isTauriRuntime()) {
        try {
          const envelope: SyncEnvelopeV2 = {
            schemaVersion: 2,
            books: allBooks,
            __kvBundle: collectKvBundle(),
            requestReply: Boolean(options?.requestReply),
          };
          const count = await invoke<number>('lan_sync_broadcast_delta', {
            workspaceJson: JSON.stringify(envelope),
          });
          if (count > 0) set((state) => {
            state.lastSyncAt = Date.now();
          });
          await get().refreshStatus();
          return count;
        } catch {
          return 0;
        }
      }

      const activeWorkspace = allBooks[0];
      if (browserChannel && activeWorkspace) {
        const msg: BrowserSyncMsg = {
          type: 'delta',
          senderId: get().deviceId,
          sentAt: Date.now(),
          workspace: activeWorkspace,
        };
        browserChannel.postMessage(msg);
        set((state) => {
          state.lastSyncAt = Date.now();
        });
        get().appendLog('已向同源多标签页广播最新 Delta 变更');
        return Math.max(0, get().browserPeerCount - 1);
      }

      return 0;
    },

    initSyncEngine: async () => {
      if (started) return;
      started = true;

      // 监听本地 bookStore 保存完成事件，400ms 防抖自动广播 Delta
      let previousSavedAt = useBookStore.getState().lastSavedAt;
      unsubscribeBook = useBookStore.subscribe((state) => {
        if (applyingRemote) {
          previousSavedAt = state.lastSavedAt;
          return;
        }
        if (state.lastSavedAt && state.lastSavedAt !== previousSavedAt) {
          previousSavedAt = state.lastSavedAt;
          const currentSync = get();
          if (!currentSync.autoPushSync) return;
          const hasTargets = isTauriRuntime()
            ? currentSync.pairedCount > 0
            : currentSync.browserPeerCount > 1;
          if (!hasTargets) return;

          if (pushDebounceTimer) clearTimeout(pushDebounceTimer);
          pushDebounceTimer = setTimeout(() => {
            if (!get().autoPushSync) return;
            void get().broadcastNow();
          }, 400);
        }
      });

      if (isTauriRuntime()) {
        try {
          const snap = await invoke<LanSyncStatusSnapshot>('lan_sync_start');
          set((state) => {
            state.active = snap.active;
            state.runtimeMode = 'tauri-lan';
            state.deviceId = snap.deviceId;
            state.deviceName = snap.deviceName;
            state.localIp = snap.localIp || '';
            state.localIps =
              snap.localIps && snap.localIps.length > 0
                ? snap.localIps
                : snap.localIp
                  ? [snap.localIp]
                  : [];
            state.port = snap.port;
            state.pairingPin = snap.pairingPin;
            state.peers = snap.peers;
            state.pairedCount = snap.pairedCount;
            state.logs = snap.logs;
          });
        } catch (error) {
          get().appendLog(
            `启动局域网同步服务失败：${error instanceof Error ? error.message : '未知错误'}`,
          );
        }

        if (!started) return;
        let polling = false;
        pollTimer = setInterval(() => {
          if (polling) return;
          polling = true;
          void (async () => {
            try {
              await get().refreshStatus();
              const deltas = await invoke<IncomingDeltaPayload[]>(
                'lan_sync_drain_deltas',
              );
              if (deltas.length === 0) return;

              let shouldSendReply = false;
              const localBooksBefore = await collectAllBooksForSync();
              for (const delta of deltas) {
                const rawParsed = JSON.parse(delta.workspaceJson) as unknown;
                const { books: incBooks, kvBundle, requestReply } =
                  extractIncomingBooks(rawParsed);
                if (requestReply) {
                  shouldSendReply = true;
                }
                if (incBooks.length === 0 && !kvBundle) continue;

                const report = computeSyncDiffReport(
                  localBooksBefore,
                  incBooks,
                  delta.senderDeviceName,
                  kvBundle,
                );

                // 开启「合并前先对比确认」且存在实际变动时，挂起预览并唤起对比面板
                if (get().confirmBeforeMerge && report.hasMeaningfulChanges) {
                  set((state) => {
                    state.pendingSync = {
                      id: report.id,
                      senderDeviceName: delta.senderDeviceName,
                      report,
                      incomingBooks: incBooks,
                      kvBundle,
                    };
                  });
                  get().appendLog(
                    `收到「${delta.senderDeviceName}」同步待确认：${formatSyncDiffBrief(report)}`,
                  );
                  useUiStore.getState().setSyncModalOpen(true);
                  useUiStore
                    .getState()
                    .showToast(
                      `收到来自「${delta.senderDeviceName}」的同步，请核对内容对比后确认合并`,
                    );
                  continue;
                }

                applyingRemote = true;
                try {
                  if (kvBundle) {
                    await applyIncomingKvBundle(kvBundle);
                  }
                  if (incBooks.length === 0) continue;
                  const result = await useBookStore
                    .getState()
                    .mergeIncomingSyncBooks(incBooks, get().lastSyncAt);

                  if (result.changed) {
                    const appliedReport: SyncDiffReport = {
                      ...report,
                      appliedAt: Date.now(),
                      potentialConflicts: Math.max(
                        report.potentialConflicts,
                        result.conflictsCreated,
                      ),
                    };
                    set((state) => {
                      state.lastSyncAt = Date.now();
                      state.recentDiffReports.unshift(appliedReport);
                      if (state.recentDiffReports.length > 8) {
                        state.recentDiffReports.length = 8;
                      }
                    });
                    const brief = formatSyncDiffBrief(appliedReport);
                    get().appendLog(
                      `已自动合并「${delta.senderDeviceName}」：${brief}`,
                    );
                    useUiStore
                      .getState()
                      .showToast(
                        `已合并来自「${delta.senderDeviceName}」：${brief}`,
                      );
                  }
                } finally {
                  applyingRemote = false;
                }
              }
              // 双向握手回传：收到对端首次配对/主动同步请求后，回传一次本机全书架（requestReply=false 防死循环）
              if (shouldSendReply) {
                await get().broadcastNow({ requestReply: false });
              }
            } catch {
              applyingRemote = false;
            } finally {
              polling = false;
            }
          })();
        }, 1400);

        return;
      }

      // 浏览器预览模式：启用 BroadcastChannel 实时多标签页同步
      if (typeof BroadcastChannel !== 'undefined') {
        const myId = `${getDeviceId()}_${Math.random().toString(36).slice(2, 6)}`;
        set((state) => {
          state.active = true;
          state.runtimeMode = 'browser-channel';
          state.deviceId = myId;
        });

        browserChannel = new BroadcastChannel(CHANNEL_NAME);
        browserChannel.onmessage = (event: MessageEvent<BrowserSyncMsg>) => {
          const msg = event.data;
          if (!msg || msg.senderId === myId) return;

          if (msg.type === 'hello') {
            knownBrowserPeers.add(msg.senderId);
            set((state) => {
              state.browserPeerCount = knownBrowserPeers.size + 1;
            });
            browserChannel?.postMessage({
              type: 'pong',
              senderId: myId,
            } satisfies BrowserSyncMsg);
            get().appendLog('检测到同源新窗口上线，实时通道已连接');
          } else if (msg.type === 'pong') {
            knownBrowserPeers.add(msg.senderId);
            set((state) => {
              state.browserPeerCount = knownBrowserPeers.size + 1;
            });
          } else if (msg.type === 'delta') {
            knownBrowserPeers.add(msg.senderId);
            set((state) => {
              state.browserPeerCount = knownBrowserPeers.size + 1;
            });
            void (async () => {
              applyingRemote = true;
              try {
                const res = await useBookStore
                  .getState()
                  .mergeIncomingSyncWorkspace(msg.workspace, get().lastSyncAt);
                if (res.changed) {
                  set((state) => {
                    state.lastSyncAt = Date.now();
                  });
                  get().appendLog('已合并来自其他标签页的实时 Delta 变更');
                  if (res.conflictsCreated > 0) {
                    useUiStore
                      .getState()
                      .showToast(
                        `检测到同步冲突，已自动留存 ${res.conflictsCreated} 份冲突快照`,
                      );
                  }
                }
              } finally {
                applyingRemote = false;
              }
            })();
          }
        };

        browserChannel.postMessage({
          type: 'hello',
          senderId: myId,
        } satisfies BrowserSyncMsg);
        get().appendLog('同源多标签页实时同步通道已开启');
      }
    },
  })),
);

export function disposeSyncTimers(): void {
  unsubscribeBook?.();
  unsubscribeBook = undefined;
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (pushDebounceTimer) {
    clearTimeout(pushDebounceTimer);
    pushDebounceTimer = null;
  }
  if (browserChannel) {
    browserChannel.close();
    browserChannel = null;
  }
  started = false;
}
