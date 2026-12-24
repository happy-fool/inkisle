import { useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Feather,
  GitBranch,
  History,
  MessageSquarePlus,
  RefreshCw,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  APP_NAME,
  APP_TAGLINE,
  CHANGELOG_ENTRIES,
  getRuntimePlatformLabel,
  GITHUB_ISSUES_URL,
  GITHUB_RELEASES_URL,
  GITHUB_REPO,
  GITHUB_OWNER,
  GITHUB_REPO_URL,
  isAndroidRuntime,
  openExternalUrl,
} from '@/lib/appMeta';
import {
  INK_MODAL_ANIMATE,
  INK_MODAL_EXIT,
  INK_MODAL_INITIAL,
  INK_MODAL_TRANSITION,
} from '@/lib/motion';
import { useUiStore } from '@/stores/uiStore';
import { useUpdateStore } from '@/stores/updateStore';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCheckTime(ts: number | null): string {
  if (!ts) return '尚未检查';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `上次检查 ${hh}:${mm}`;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  const showToast = useUiStore((s) => s.showToast);

  const currentVersion = useUpdateStore((s) => s.currentVersion);
  const isPortable = useUpdateStore((s) => s.isPortable);
  const autoCheckEnabled = useUpdateStore((s) => s.autoCheckEnabled);
  const status = useUpdateStore((s) => s.status);
  const latestVersion = useUpdateStore((s) => s.latestVersion);
  const releaseNotes = useUpdateStore((s) => s.releaseNotes);
  const releaseUrl = useUpdateStore((s) => s.releaseUrl);
  const androidApkUrl = useUpdateStore((s) => s.androidApkUrl);
  const portableExeUrl = useUpdateStore((s) => s.portableExeUrl);
  const canNativeInstall = useUpdateStore((s) => s.canNativeInstall);
  const downloadProgress = useUpdateStore((s) => s.downloadProgress);
  const downloadedBytes = useUpdateStore((s) => s.downloadedBytes);
  const totalBytes = useUpdateStore((s) => s.totalBytes);
  const errorMessage = useUpdateStore((s) => s.errorMessage);
  const lastCheckedAt = useUpdateStore((s) => s.lastCheckedAt);

  const initVersion = useUpdateStore((s) => s.initVersion);
  const setAutoCheckEnabled = useUpdateStore((s) => s.setAutoCheckEnabled);
  const checkForUpdates = useUpdateStore((s) => s.checkForUpdates);
  const installNativeUpdate = useUpdateStore((s) => s.installNativeUpdate);

  const platformLabel = isPortable
    ? 'Windows 便携版'
    : getRuntimePlatformLabel();
  const isAndroid = isAndroidRuntime();
  const latestLocalEntry = CHANGELOG_ENTRIES[0]!;

  useEffect(() => {
    if (!open) return;
    void initVersion();
  }, [open, initVersion]);

  if (!open) return null;

  const handleCopyRepoUrl = async () => {
    try {
      await navigator.clipboard.writeText(GITHUB_REPO_URL);
      showToast('已复制 GitHub 仓库地址');
    } catch {
      showToast(GITHUB_REPO_URL);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-[3px]"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
    >
      <motion.div
        initial={INK_MODAL_INITIAL}
        animate={INK_MODAL_ANIMATE}
        exit={INK_MODAL_EXIT}
        transition={INK_MODAL_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[24px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border-strong)',
          boxShadow: 'var(--shadow-lg)',
        }}
      >
        {/* 顶栏 */}
        <div
          className="flex shrink-0 items-center justify-between px-5 py-4"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-10 w-10 items-center justify-center rounded-[14px]"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <Feather className="h-5 w-5" strokeWidth={1.9} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  className="font-serif-literary m-0 text-[18px] font-semibold tracking-[0.02em]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {APP_NAME}
                </h2>
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                  style={{
                    backgroundColor: 'var(--color-lore-bg)',
                    color: 'var(--color-lore)',
                  }}
                >
                  v{currentVersion}
                </span>
                <span
                  className="hidden rounded-full px-2 py-0.5 text-[10.5px] font-medium sm:inline-flex"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {platformLabel}
                </span>
              </div>
              <p
                className="mt-0.5 mb-0 text-[12px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {APP_TAGLINE}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭关于页"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-subtle)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主体内容（可滚动） */}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {/* 1. 自动更新检查卡片 */}
          <section
            className="flex flex-col gap-3 rounded-[18px] p-4"
            style={{
              backgroundColor: 'var(--bg-base)',
              border:
                status === 'available'
                  ? '1.5px solid var(--color-fs)'
                  : '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {status === 'available' ? (
                  <Sparkles
                    className="h-4 w-4 shrink-0"
                    style={{ color: 'var(--color-fs)' }}
                  />
                ) : status === 'up-to-date' ? (
                  <CheckCircle2
                    className="h-4 w-4 shrink-0"
                    style={{ color: 'var(--color-loc)' }}
                  />
                ) : (
                  <RefreshCw
                    className={`h-4 w-4 shrink-0 ${
                      status === 'checking' || status === 'downloading'
                        ? 'animate-spin'
                        : ''
                    }`}
                    style={{ color: 'var(--text-secondary)' }}
                  />
                )}
                <div className="flex flex-col">
                  <span
                    className="text-[13.5px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {status === 'checking'
                      ? '正在连接 GitHub 检查更新…'
                      : status === 'downloading'
                        ? `正在下载新版本 v${latestVersion ?? ''}（${downloadProgress}%）`
                        : status === 'ready'
                          ? '更新安装完成，正在重启墨屿…'
                          : status === 'available'
                            ? `发现新版本 v${latestVersion}`
                            : status === 'up-to-date'
                              ? `当前已是最新版本（v${currentVersion}）`
                              : status === 'error'
                                ? '检查更新失败'
                                : '软件版本与自动更新'}
                  </span>
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {status === 'error' && errorMessage
                      ? errorMessage
                      : status === 'downloading' && totalBytes > 0
                        ? `${formatBytes(downloadedBytes)} / ${formatBytes(totalBytes)}`
                        : `${formatCheckTime(lastCheckedAt)} · 更新源 GitHub Releases`}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {status === 'available' ? (
                  canNativeInstall ? (
                    <button
                      type="button"
                      onClick={() => void installNativeUpdate()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {isPortable
                        ? '原地替换便携版并重启'
                        : '立即下载并重启更新'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void openExternalUrl(
                          isAndroid && androidApkUrl
                            ? androidApkUrl
                            : isPortable && portableExeUrl
                              ? portableExeUrl
                              : releaseUrl,
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--text-primary)',
                        color: 'var(--bg-surface)',
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {isAndroid && androidApkUrl
                        ? '下载新版 APK'
                        : isPortable && portableExeUrl
                          ? '下载新版便携版'
                          : '前往 Release 下载'}
                    </button>
                  )
                ) : status === 'error' && isPortable && portableExeUrl ? (
                  <button
                    type="button"
                    onClick={() => void openExternalUrl(portableExeUrl)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    手动下载新版便携版
                  </button>
                ) : null}

                <button
                  type="button"
                  disabled={status === 'checking' || status === 'downloading'}
                  onClick={() => void checkForUpdates(false)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      status === 'checking' ? 'animate-spin' : ''
                    }`}
                  />
                  检查更新
                </button>
              </div>
            </div>

            {/* 下载进度条 */}
            {status === 'downloading' || status === 'ready' ? (
              <div
                className="h-2 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${Math.max(4, downloadProgress)}%`,
                    backgroundColor: 'var(--color-loc)',
                  }}
                />
              </div>
            ) : null}

            {/* 若远端检测到新版本且附带更新说明，置顶预览 */}
            {status === 'available' && releaseNotes ? (
              <div
                className="rounded-[12px] p-3 text-[12px] leading-relaxed whitespace-pre-wrap"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px dashed var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                <div
                  className="mb-1 text-[11px] font-semibold"
                  style={{ color: 'var(--color-fs)' }}
                >
                  v{latestVersion} 新版更新说明
                </div>
                {releaseNotes}
              </div>
            ) : null}

            {/* 启动自动检查开关 */}
            <div
              className="flex items-center justify-between pt-2 text-[12px]"
              style={{ borderTop: '1px dashed var(--border-subtle)' }}
            >
              <span style={{ color: 'var(--text-secondary)' }}>
                启动应用时静默检查 GitHub 新版本
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={autoCheckEnabled}
                onClick={() => setAutoCheckEnabled(!autoCheckEnabled)}
                className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors"
                style={{
                  backgroundColor: autoCheckEnabled
                    ? 'var(--color-loc)'
                    : 'var(--border-strong)',
                }}
              >
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full transition-transform"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    transform: autoCheckEnabled
                      ? 'translateX(18px)'
                      : 'translateX(3px)',
                  }}
                />
              </button>
            </div>
          </section>

          {/* 2. GitHub 仓库与开源链接 */}
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span
                className="flex items-center gap-1.5 text-[12.5px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                <GitBranch
                  className="h-3.5 w-3.5"
                  style={{ color: 'var(--color-char)' }}
                />
                开源仓库与发布通道
              </span>
              <button
                type="button"
                onClick={() => void handleCopyRepoUrl()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-subtle)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Copy className="h-3 w-3" />
                复制链接
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                {
                  label: 'GitHub 仓库',
                  sub: `${GITHUB_OWNER}/${GITHUB_REPO}`,
                  url: GITHUB_REPO_URL,
                  Icon: GitBranch,
                  accent: 'var(--color-char)',
                  bg: 'var(--color-char-bg)',
                },
                {
                  label: '发行版下载',
                  sub: 'Windows / APK',
                  url: GITHUB_RELEASES_URL,
                  Icon: Tag,
                  accent: 'var(--color-loc)',
                  bg: 'var(--color-loc-bg)',
                },
                {
                  label: '反馈与建议',
                  sub: '提交 Issue',
                  url: GITHUB_ISSUES_URL,
                  Icon: MessageSquarePlus,
                  accent: 'var(--color-lore)',
                  bg: 'var(--color-lore-bg)',
                },
              ].map(({ label, sub, url, Icon, accent, bg }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => void openExternalUrl(url)}
                  className="group flex cursor-pointer items-center gap-2.5 rounded-[14px] px-3 py-2.5 text-left transition-all hover:bg-[var(--bg-subtle)]"
                  style={{
                    backgroundColor: 'var(--bg-base)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <span
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                    style={{ backgroundColor: bg, color: accent }}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span
                        className="truncate text-[12.5px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {label}
                      </span>
                      <ExternalLink
                        className="h-3 w-3 shrink-0 opacity-45 transition-opacity group-hover:opacity-100"
                        style={{ color: 'var(--text-muted)' }}
                      />
                    </div>
                    <div
                      className="truncate text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {sub}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 3. 最新版本更新介绍（仅展示最新版本，保持页面简洁清爽） */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center gap-1.5">
              <History
                className="h-3.5 w-3.5"
                style={{ color: 'var(--color-stage)' }}
              />
              <span
                className="text-[12.5px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                最新版本更新介绍
              </span>
            </div>

            <div
              className="rounded-[16px] p-3.5"
              style={{
                backgroundColor: 'var(--bg-base)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                    style={{
                      backgroundColor: 'var(--text-primary)',
                      color: 'var(--bg-surface)',
                    }}
                  >
                    v{latestLocalEntry.version}
                  </span>
                  <span
                    className="text-[13px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {latestLocalEntry.title}
                  </span>
                </div>
                <span
                  className="text-[11px] tabular-nums"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {latestLocalEntry.date}
                </span>
              </div>
              <ul className="m-0 flex flex-col gap-1 pl-4 text-[12px] leading-relaxed">
                {latestLocalEntry.highlights.map((item) => (
                  <li key={item} style={{ color: 'var(--text-secondary)' }}>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>

        {/* 底栏 */}
        <div
          className="flex shrink-0 items-center justify-between px-5 py-3 text-[11.5px]"
          style={{
            borderTop: '1px solid var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <span>本地优先 · SQLite 持久化 · 隐私零云端强制依赖</span>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full px-3.5 py-1 text-[12px] font-medium"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            关闭
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
