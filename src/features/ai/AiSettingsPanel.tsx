import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Plug,
  RefreshCw,
  RotateCcw,
  Search,
  Terminal,
} from 'lucide-react';
import { isTauriRuntime } from '@/lib/device';
import {
  detectLocalAiCli,
  fetchAvailableModels,
  testAiConnection,
  type AiCliDetectResult,
} from '@/lib/aiClient';
import {
  AI_PROVIDER_PRESETS,
  useAiStore,
  type AiApiProtocol,
  type AiProviderGroup,
} from '@/stores/aiStore';
import { useUiStore } from '@/stores/uiStore';

const GROUP_SECTIONS: ReadonlyArray<{ id: AiProviderGroup; label: string }> = [
  { id: 'subscription', label: '订阅（本机 CLI）' },
  { id: 'api', label: '按量 API' },
  { id: 'local', label: '本地与自定义' },
];

const HTTP_PROTOCOLS: ReadonlyArray<{
  id: AiApiProtocol;
  label: string;
}> = [
  { id: 'chat_completions', label: 'Chat Completions' },
  { id: 'openai_responses', label: 'OpenAI Responses (Codex)' },
  { id: 'gemini_native', label: 'Gemini 原生' },
];

export function AiSettingsPanel() {
  const config = useAiStore((s) => s.config);
  const logs = useAiStore((s) => s.logs);
  const applyPreset = useAiStore((s) => s.applyPreset);
  const updateConfig = useAiStore((s) => s.updateConfig);
  const resetConfig = useAiStore((s) => s.resetConfig);
  const clearLogs = useAiStore((s) => s.clearLogs);
  const showToast = useUiStore((s) => s.showToast);

  const [showKey, setShowKey] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [fetchModelsError, setFetchModelsError] = useState<string | null>(null);
  const [cliDetecting, setCliDetecting] = useState(false);
  const [cliStatus, setCliStatus] = useState<AiCliDetectResult | null>(null);
  const [logsExpanded, setLogsExpanded] = useState(false);

  // 本机 MCP 服务端状态
  const [mcpRunning, setMcpRunning] = useState(false);
  const [mcpEndpoint, setMcpEndpoint] = useState('http://127.0.0.1:17420/mcp');
  const [mcpBusy, setMcpBusy] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    void invoke<{ running: boolean; endpoint: string }>('mcp_server_status')
      .then((res) => {
        setMcpRunning(res.running);
        setMcpEndpoint(res.endpoint);
      })
      .catch(() => {});
  }, []);

  const handleToggleMcp = async () => {
    if (!isTauriRuntime()) {
      showToast('MCP 本机服务仅支持在桌面端启动');
      return;
    }
    setMcpBusy(true);
    try {
      const cmd = mcpRunning ? 'mcp_server_stop' : 'mcp_server_start';
      const res = await invoke<{ running: boolean; endpoint: string }>(cmd);
      setMcpRunning(res.running);
      setMcpEndpoint(res.endpoint);
      showToast(
        res.running
          ? `MCP 服务已启动：${res.endpoint}`
          : '本机 MCP 服务已停止',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setMcpBusy(false);
    }
  };

  const handleCopyMcpConfig = async () => {
    const snippet = JSON.stringify(
      {
        mcpServers: {
          inkisle: {
            url: mcpEndpoint,
            transport: 'http',
          },
        },
      },
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(snippet);
      showToast('已复制 MCP 接入配置 JSON（可直接粘贴到 Antigravity / Cursor / Claude）');
    } catch {
      showToast('复制失败');
    }
  };

  const activePreset = useMemo(
    () =>
      AI_PROVIDER_PRESETS.find((p) => p.id === config.providerPreset) ??
      AI_PROVIDER_PRESETS[0]!,
    [config.providerPreset],
  );

  const isCliMode =
    config.protocol === 'codex_cli' || config.protocol === 'gemini_cli';

  const filteredFetchedModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return fetchedModels.slice(0, 60);
    return fetchedModels
      .filter((m) => m.toLowerCase().includes(q))
      .slice(0, 60);
  }, [fetchedModels, modelSearch]);

  // 切到 Codex CLI / Gemini CLI 时自动检测一次本机 CLI 状态
  useEffect(() => {
    if (!activePreset.cliTool) {
      setCliStatus(null);
      return;
    }
    let cancelled = false;
    setCliDetecting(true);
    void detectLocalAiCli(activePreset.cliTool).then((res) => {
      if (!cancelled) {
        setCliStatus(res);
        setCliDetecting(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePreset.cliTool]);

  const handleDetectCli = async () => {
    if (!activePreset.cliTool) return;
    setCliDetecting(true);
    const res = await detectLocalAiCli(activePreset.cliTool);
    setCliStatus(res);
    setCliDetecting(false);
  };

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setFetchModelsError(null);
    try {
      const list = await fetchAvailableModels(config);
      setFetchedModels(list);
      showToast(`已同步 ${list.length} 个可用模型`);
    } catch (err) {
      setFetchModelsError(err instanceof Error ? err.message : String(err));
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setTestResult(null);
    try {
      const reply = await testAiConnection(config);
      setTestResult({ ok: true, message: `连通成功：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleCopyLogs = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(logs, null, 2));
      showToast('已复制 AI 请求诊断日志');
    } catch {
      showToast('复制失败');
    }
  };

  return (
    <div className="flex min-h-[430px] flex-col gap-4 md:flex-row">
      {/* 左侧：按分组排列的服务商侧栏（复刻清晰直观的左列表右详情布局） */}
      <aside
        className="flex w-full shrink-0 flex-col gap-3 rounded-2xl p-2.5 md:w-[228px]"
        style={{
          backgroundColor: 'var(--bg-base)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {GROUP_SECTIONS.map((sec) => {
          const items = AI_PROVIDER_PRESETS.filter((p) => p.group === sec.id);
          return (
            <div key={sec.id} className="flex flex-col gap-1">
              <div
                className="px-2 py-0.5 text-[10.5px] font-semibold tracking-[0.04em]"
                style={{ color: 'var(--text-muted)' }}
              >
                {sec.label}
              </div>
              {items.map((preset) => {
                const active = config.providerPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      applyPreset(preset.id);
                      setTestResult(null);
                      setFetchedModels([]);
                      setFetchModelsError(null);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--bg-surface)'
                        : 'transparent',
                      border: `1px solid ${
                        active ? 'var(--border-strong)' : 'transparent'
                      }`,
                      boxShadow: active ? 'var(--shadow-sm)' : 'none',
                    }}
                  >
                    <span
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold"
                      style={{
                        backgroundColor: active
                          ? 'var(--text-primary)'
                          : 'var(--bg-subtle)',
                        color: active
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {preset.monogram}
                    </span>
                    <span
                      className="truncate text-[12.5px] font-medium"
                      style={{
                        color: active
                          ? 'var(--text-primary)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </aside>

      {/* 右侧：当前选中服务商的配置详情卡片 */}
      <section
        className="flex min-w-0 flex-1 flex-col gap-4 rounded-2xl p-5"
        style={{
          backgroundColor: 'var(--bg-base)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {/* 头部标题 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[12px] font-bold"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              {activePreset.monogram}
            </span>
            <div>
              <h3
                className="m-0 text-[15px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {activePreset.label}
              </h3>
              <p
                className="m-0 text-[11.5px]"
                style={{ color: 'var(--text-muted)' }}
              >
                {activePreset.desc}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              resetConfig();
              setTestResult(null);
              showToast('已恢复默认服务配置');
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-muted)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <RotateCcw className="h-3 w-3" />
            重置
          </button>
        </div>

        {/* ===== 分支 A：本机官方 CLI 订阅模式（Codex CLI / Gemini CLI） ===== */}
        {isCliMode ? (
          <div
            className="flex flex-col gap-2.5 rounded-xl p-3.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12.5px] font-medium">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: cliStatus?.found
                      ? 'var(--color-loc)'
                      : 'var(--danger-color)',
                  }}
                />
                <span
                  style={{
                    color: cliStatus?.found
                      ? 'var(--color-loc)'
                      : 'var(--text-primary)',
                  }}
                >
                  {cliDetecting
                    ? '正在检测本机 CLI…'
                    : cliStatus?.found
                      ? cliStatus.detail
                      : cliStatus?.detail || '尚未检测本机 CLI'}
                </span>
              </div>

              <button
                type="button"
                disabled={cliDetecting}
                onClick={() => void handleDetectCli()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {cliDetecting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                检测
              </button>
            </div>

            <p
              className="m-0 text-[11.5px] leading-relaxed"
              style={{ color: 'var(--text-muted)' }}
            >
              通过本机官方 CLI 使用订阅额度。InkIsle
              不读取也不保存你的账号凭证；每次请求都在空的临时目录里以只读沙箱运行，安全合规。
            </p>

            {activePreset.installHint ? (
              <div
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 font-mono text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Terminal className="h-3.5 w-3.5 shrink-0 opacity-70" />
                <span className="truncate">{activePreset.installHint}</span>
              </div>
            ) : null}
          </div>
        ) : (
          /* ===== 分支 B：HTTP API / 内网中转站模式 ===== */
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  className="mb-1 block text-[11.5px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  接口地址（Base URL）
                </label>
                <input
                  type="text"
                  value={config.baseUrl}
                  onChange={(e) => updateConfig({ baseUrl: e.target.value })}
                  placeholder="https://api.deepseek.com/v1 或 http://192.168.x.x:端口/v1"
                  className="w-full rounded-xl px-3 py-2 text-[12.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label
                  className="mb-1 block text-[11.5px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  API Key（Ollama / 免密中转可留空）
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={config.apiKey}
                    onChange={(e) => updateConfig({ apiKey: e.target.value })}
                    placeholder="sk-... / AIza..."
                    className="w-full rounded-xl py-2 pr-9 pl-3 text-[12.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2.5 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {showKey ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--text-muted)' }}
                >
                  协议：
                </span>
                {HTTP_PROTOCOLS.map((p) => {
                  const active = config.protocol === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => updateConfig({ protocol: p.id })}
                      className="cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: active
                          ? 'var(--text-primary)'
                          : 'var(--bg-surface)',
                        color: active
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <label
                className="inline-flex cursor-pointer items-center gap-1.5 text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(config.allowInsecureTls)}
                  onChange={(e) =>
                    updateConfig({ allowInsecureTls: e.target.checked })
                  }
                />
                <span>允许自签名证书</span>
              </label>
            </div>
          </div>
        )}

        {/* 模型选择 + 同步模型列表（可搜索） */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              className="text-[12px] font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              模型
            </label>
            {!isCliMode ? (
              <button
                type="button"
                disabled={fetchingModels}
                onClick={() => void handleFetchModels()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                {fetchingModels ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                {fetchingModels ? '同步中…' : '同步模型列表'}
              </button>
            ) : null}
          </div>

          <input
            type="text"
            value={config.model}
            onChange={(e) => updateConfig({ model: e.target.value })}
            placeholder="填写模型名，或点击右上角同步模型列表"
            className="w-full rounded-xl px-3.5 py-2 text-[12.5px] outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />

          {fetchModelsError ? (
            <div
              className="text-[11px]"
              style={{ color: 'var(--danger-color)' }}
            >
              {fetchModelsError}
            </div>
          ) : null}

          {fetchedModels.length > 0 ? (
            <div
              className="rounded-xl p-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <div
                className="mb-1.5 flex items-center gap-1.5 rounded-lg px-2 py-1"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <Search
                  className="h-3 w-3 shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder={`搜索已同步的 ${fetchedModels.length} 个模型…`}
                  className="w-full bg-transparent text-[11.5px] outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
              <div className="flex max-h-[110px] flex-wrap gap-1 overflow-y-auto">
                {filteredFetchedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      updateConfig({ model: m });
                      showToast(`已选择模型：${m}`);
                    }}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[11px]"
                    style={{
                      backgroundColor:
                        config.model === m
                          ? 'var(--text-primary)'
                          : 'var(--bg-base)',
                      color:
                        config.model === m
                          ? 'var(--bg-surface)'
                          : 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          ) : activePreset.suggestedModels.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {activePreset.suggestedModels.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updateConfig({ model: m })}
                  className="cursor-pointer rounded-full px-2 py-0.5 text-[11px]"
                  style={{
                    backgroundColor:
                      config.model === m
                        ? 'var(--text-primary)'
                        : 'var(--bg-surface)',
                    color:
                      config.model === m
                        ? 'var(--bg-surface)'
                        : 'var(--text-muted)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* 底部操作条：温度 + 测试连通性 + 日志开关 */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2 text-[11.5px]">
            <span style={{ color: 'var(--text-muted)' }}>温度</span>
            <input
              type="range"
              min={0.1}
              max={1.3}
              step={0.05}
              value={config.temperature}
              onChange={(e) =>
                updateConfig({ temperature: Number(e.target.value) })
              }
              className="w-[90px] accent-current"
              style={{ color: 'var(--color-lore)' }}
            />
            <span
              className="tabular-nums"
              style={{ color: 'var(--text-secondary)' }}
            >
              {config.temperature.toFixed(2)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLogsExpanded((v) => !v)}
              className="cursor-pointer rounded-full px-3 py-1.5 text-[11.5px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              请求日志 ({logs.length})
            </button>

            <button
              type="button"
              disabled={testingConn}
              onClick={() => void handleTestConnection()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium disabled:opacity-50"
              style={{
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-surface)',
              }}
            >
              {testingConn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {testingConn ? '测试中…' : '测试连通性'}
            </button>
          </div>
        </div>

        {testResult ? (
          <div
            className="rounded-xl px-3.5 py-2 text-[12px]"
            style={{
              backgroundColor: testResult.ok
                ? 'var(--color-loc-bg)'
                : 'var(--danger-bg)',
              color: testResult.ok
                ? 'var(--color-loc)'
                : 'var(--danger-color)',
              border: `1px solid ${
                testResult.ok ? 'var(--color-loc)' : 'var(--danger-color)'
              }`,
            }}
          >
            {testResult.message}
          </div>
        ) : null}

        {logsExpanded ? (
          <div
            className="flex flex-col gap-2 rounded-xl p-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between text-[11.5px]">
              <span
                className="font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                请求诊断日志
              </span>
              {logs.length > 0 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyLogs()}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[10.5px]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    复制日志
                  </button>
                  <button
                    type="button"
                    onClick={() => clearLogs()}
                    className="cursor-pointer rounded-full px-2 py-0.5 text-[10.5px]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    清空
                  </button>
                </div>
              ) : null}
            </div>
            {logs.length === 0 ? (
              <div
                className="text-[11px]"
                style={{ color: 'var(--text-muted)' }}
              >
                暂无请求记录。测试连接或调用 AI 后会在此显示状态码、耗时与响应原文。
              </div>
            ) : (
              <div className="flex max-h-[160px] flex-col gap-1.5 overflow-y-auto">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg px-2.5 py-1.5 text-[10.5px]"
                    style={{
                      backgroundColor: 'var(--bg-base)',
                      border: `1px solid ${
                        entry.ok
                          ? 'var(--border-subtle)'
                          : 'var(--danger-color)'
                      }`,
                    }}
                  >
                    <div className="flex flex-wrap justify-between gap-1">
                      <span
                        className="font-semibold"
                        style={{
                          color: entry.ok
                            ? 'var(--color-loc)'
                            : 'var(--danger-color)',
                        }}
                      >
                        [{entry.ok ? 'OK' : 'FAIL'}] {entry.action} ·{' '}
                        {entry.method}{' '}
                        {entry.status !== null ? `(${entry.status})` : ''}
                      </span>
                      <span
                        className="tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {entry.durationMs}ms · {entry.model}
                      </span>
                    </div>
                    <div
                      className="truncate font-mono text-[10px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {entry.url}
                    </div>
                    {entry.error ? (
                      <div
                        className="break-all"
                        style={{ color: 'var(--danger-color)' }}
                      >
                        {entry.error}
                      </div>
                    ) : null}
                    {entry.responsePreview ? (
                      <div
                        className="line-clamp-2 break-all font-mono text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {entry.responsePreview}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* 本机 MCP 服务端开关（供外部 Agent 对接墨屿书库与设定集） */}
        <div
          className="flex flex-col gap-2 rounded-xl p-3.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Plug
                className="h-3.5 w-3.5"
                style={{
                  color: mcpRunning
                    ? 'var(--color-loc)'
                    : 'var(--text-secondary)',
                }}
              />
              <span
                className="text-[12.5px] font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                本机 MCP 服务（外部 Agent 对接）
              </span>
              <span
                className="rounded-full px-2 py-0.5 text-[10.5px] font-medium"
                style={{
                  backgroundColor: mcpRunning
                    ? 'var(--color-loc-bg)'
                    : 'var(--bg-base)',
                  color: mcpRunning
                    ? 'var(--color-loc)'
                    : 'var(--text-muted)',
                }}
              >
                {mcpRunning ? '运行中' : '未启动'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyMcpConfig()}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-base)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <Copy className="h-3 w-3" />
                复制 MCP 配置
              </button>
              <button
                type="button"
                disabled={mcpBusy}
                onClick={() => void handleToggleMcp()}
                className="cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-medium disabled:opacity-50"
                style={{
                  backgroundColor: mcpRunning
                    ? 'var(--danger-bg)'
                    : 'var(--text-primary)',
                  color: mcpRunning
                    ? 'var(--danger-color)'
                    : 'var(--bg-surface)',
                }}
              >
                {mcpBusy ? '处理中…' : mcpRunning ? '停止服务' : '启动 MCP'}
              </button>
            </div>
          </div>

          <p
            className="m-0 text-[11px] leading-relaxed"
            style={{ color: 'var(--text-muted)' }}
          >
            仅监听本机回环 <code>{mcpEndpoint}</code>（默认关闭）。开启后，Antigravity / Cursor / Claude / Codex 等外部 Agent 可直接通过标准 MCP JSON-RPC 2.0 读写你的书架、大纲、正文、伏笔与设定集（支持 <code>list_books</code> / <code>list_chapters</code> / <code>read_chapter</code> / <code>list_entities</code> / <code>list_foreshadowings</code> / <code>create_entity</code>）。
          </p>
        </div>
      </section>
    </div>
  );
}
