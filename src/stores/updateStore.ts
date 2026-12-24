import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { create } from 'zustand';
import {
  APP_FALLBACK_VERSION,
  compareSemver,
  GITHUB_LATEST_RELEASE_API,
  GITHUB_RELEASES_URL,
  isAndroidRuntime,
  isTauriRuntime,
} from '@/lib/appMeta';

const AUTO_CHECK_KEY = 'inkisle_auto_update_check_v1';

function readInitialAutoCheck(): boolean {
  if (typeof window === 'undefined') return true;
  const raw = window.localStorage.getItem(AUTO_CHECK_KEY);
  return raw === null ? true : raw === '1';
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error';

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

// 原生 Tauri Update 实例保存在模块级变量，避免放进 Zustand 状态树
let pendingNativeUpdate: Update | null = null;

interface UpdateState {
  currentVersion: string;
  isPortable: boolean;
  autoCheckEnabled: boolean;
  status: UpdateStatus;
  latestVersion: string | null;
  releaseNotes: string;
  releaseDate: string | null;
  releaseUrl: string;
  androidApkUrl: string | null;
  portableExeUrl: string | null;
  canNativeInstall: boolean;
  downloadProgress: number;
  downloadedBytes: number;
  totalBytes: number;
  errorMessage: string | null;
  lastCheckedAt: number | null;

  initVersion: () => Promise<string>;
  setAutoCheckEnabled: (enabled: boolean) => void;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  installNativeUpdate: () => Promise<void>;
}

async function fetchGitHubLatestRelease(): Promise<{
  version: string;
  notes: string;
  url: string;
  publishedAt: string | null;
  apkUrl: string | null;
  portableExeUrl: string | null;
} | null> {
  const resp = await fetch(GITHUB_LATEST_RELEASE_API, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });
  if (resp.status === 404) {
    return null;
  }
  if (!resp.ok) {
    throw new Error(`GitHub 接口返回 ${resp.status}`);
  }
  const data = (await resp.json()) as GitHubReleaseResponse;
  const rawTag = (data.tag_name ?? '').trim();
  if (!rawTag) return null;
  const version = rawTag.replace(/^v/i, '');
  const apkAsset = (data.assets ?? []).find(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('.apk') &&
      typeof a.browser_download_url === 'string',
  );
  const portableAsset = (data.assets ?? []).find(
    (a) =>
      typeof a.name === 'string' &&
      a.name.toLowerCase().endsWith('_portable.exe') &&
      typeof a.browser_download_url === 'string',
  );
  return {
    version,
    notes: (data.body ?? '').trim(),
    url: data.html_url || GITHUB_RELEASES_URL,
    publishedAt: data.published_at ?? null,
    apkUrl: apkAsset?.browser_download_url ?? null,
    portableExeUrl: portableAsset?.browser_download_url ?? null,
  };
}

export const useUpdateStore = create<UpdateState>()((set, get) => ({
  currentVersion: APP_FALLBACK_VERSION,
  isPortable: false,
  autoCheckEnabled: readInitialAutoCheck(),
  status: 'idle',
  latestVersion: null,
  releaseNotes: '',
  releaseDate: null,
  releaseUrl: GITHUB_RELEASES_URL,
  androidApkUrl: null,
  portableExeUrl: null,
  canNativeInstall: false,
  downloadProgress: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  errorMessage: null,
  lastCheckedAt: null,

  initVersion: async () => {
    if (isTauriRuntime()) {
      try {
        const [ver, dist] = await Promise.all([
          getVersion().catch(() => ''),
          invoke<{ isPortable?: boolean }>('app_runtime_distribution').catch(
            () => ({ isPortable: false }),
          ),
        ]);
        const nextVer = ver || get().currentVersion;
        set({
          currentVersion: nextVer,
          isPortable: Boolean(dist?.isPortable),
        });
        return nextVer;
      } catch {
        // 使用 package.json 版本回退
      }
    }
    return get().currentVersion;
  },

  setAutoCheckEnabled: (enabled) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(AUTO_CHECK_KEY, enabled ? '1' : '0');
    }
    set({ autoCheckEnabled: enabled });
  },

  checkForUpdates: async (silent = false) => {
    if (get().status === 'checking' || get().status === 'downloading') return;
    const currentVer = await get().initVersion();

    set({
      status: silent ? get().status : 'checking',
      errorMessage: null,
    });

    const isDesktopTauri = isTauriRuntime() && !isAndroidRuntime();
    const isPortable = get().isPortable;

    // 1. 桌面安装版（NSIS/MSI）优先走 Tauri 官方签名自动更新通道（便携版跳过 NSIS 避免装出双份副本）
    if (isDesktopTauri && !isPortable) {
      try {
        const update = await check();
        if (update && compareSemver(update.version, currentVer) > 0) {
          pendingNativeUpdate = update;
          set({
            status: 'available',
            latestVersion: update.version,
            releaseNotes: (update.body ?? '').trim(),
            releaseDate: update.date ?? null,
            releaseUrl: GITHUB_RELEASES_URL,
            canNativeInstall: true,
            lastCheckedAt: Date.now(),
            errorMessage: null,
          });
          return;
        }
        if (update === null) {
          pendingNativeUpdate = null;
          set({
            status: 'up-to-date',
            latestVersion: currentVer,
            canNativeInstall: false,
            lastCheckedAt: Date.now(),
            errorMessage: null,
          });
          return;
        }
      } catch {
        // 若 latest.json 暂不可达，自动回退至 GitHub Releases API 检测
        pendingNativeUpdate = null;
      }
    }

    // 2. 安卓端 / Web 预览 / 桌面端回退：查询 GitHub Releases 最新版本
    try {
      const remote = await fetchGitHubLatestRelease();
      if (!remote) {
        set({
          status: 'up-to-date',
          latestVersion: currentVer,
          canNativeInstall: false,
          lastCheckedAt: Date.now(),
          errorMessage: null,
        });
        return;
      }

      if (compareSemver(remote.version, currentVer) > 0) {
        set({
          status: 'available',
          latestVersion: remote.version,
          releaseNotes: remote.notes,
          releaseDate: remote.publishedAt,
          releaseUrl: remote.url,
          androidApkUrl: remote.apkUrl,
          portableExeUrl: remote.portableExeUrl,
          canNativeInstall: Boolean(isPortable && remote.portableExeUrl),
          lastCheckedAt: Date.now(),
          errorMessage: null,
        });
      } else {
        set({
          status: 'up-to-date',
          latestVersion: remote.version,
          releaseNotes: remote.notes,
          releaseDate: remote.publishedAt,
          releaseUrl: remote.url,
          androidApkUrl: remote.apkUrl,
          portableExeUrl: remote.portableExeUrl,
          canNativeInstall: false,
          lastCheckedAt: Date.now(),
          errorMessage: null,
        });
      }
    } catch (err) {
      if (silent) {
        set({ status: 'idle' });
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : '无法连接 GitHub 检查更新，请检查网络或代理设置';
      set({
        status: 'error',
        errorMessage: msg,
        lastCheckedAt: Date.now(),
      });
    }
  },

  installNativeUpdate: async () => {
    // Windows 便携版：走专用原地替换自更新通道，直接替换当前便携 exe 并自动重启
    if (get().isPortable) {
      const url = get().portableExeUrl;
      if (!url) return;
      set({
        status: 'downloading',
        downloadProgress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        errorMessage: null,
      });

      let unlisten: (() => void) | null = null;
      try {
        unlisten = await listen<{
          downloaded: number;
          total: number;
          percent: number;
        }>('portable-update-progress', (ev) => {
          set({
            downloadedBytes: ev.payload.downloaded,
            totalBytes: ev.payload.total,
            downloadProgress: ev.payload.percent,
          });
        });
        await invoke('portable_self_update', { downloadUrl: url });
        set({ status: 'ready', downloadProgress: 100 });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === 'string'
              ? err
              : '便携版下载或替换失败，可点击右侧按钮手动下载新版便携 exe';
        set({
          status: 'error',
          errorMessage: msg,
        });
      } finally {
        unlisten?.();
      }
      return;
    }

    const update = pendingNativeUpdate;
    if (!update) return;
    set({
      status: 'downloading',
      downloadProgress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      errorMessage: null,
    });

    try {
      let total = 0;
      let downloaded = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? 0;
          set({ totalBytes: total, downloadedBytes: 0, downloadProgress: 0 });
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength;
          const pct =
            total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 50;
          set({ downloadedBytes: downloaded, downloadProgress: pct });
        } else if (event.event === 'Finished') {
          set({ downloadProgress: 100, status: 'ready' });
        }
      });
      set({ status: 'ready', downloadProgress: 100 });
      await relaunch();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : '下载或安装更新包失败，可前往 GitHub Releases 手动下载';
      set({
        status: 'error',
        errorMessage: msg,
      });
    }
  },
}));
