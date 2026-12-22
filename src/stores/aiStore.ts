import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

export type AiApiProtocol =
  | 'chat_completions'
  | 'openai_responses'
  | 'gemini_native'
  | 'codex_cli'
  | 'gemini_cli';

export type AiProviderGroup = 'api' | 'subscription' | 'local';

export type AiProviderPresetId =
  | 'deepseek'
  | 'gemini'
  | 'qwen'
  | 'zhipu'
  | 'moonshot'
  | 'siliconflow'
  | 'openai'
  | 'openrouter'
  | 'codex_cli'
  | 'gemini_cli'
  | 'codex'
  | 'ollama'
  | 'custom';

export interface AiProviderPreset {
  id: AiProviderPresetId;
  group: AiProviderGroup;
  monogram: string;
  label: string;
  desc: string;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  protocol: AiApiProtocol;
  requiresKey: boolean;
  cliTool?: 'codex' | 'gemini';
  installHint?: string;
}

export const AI_PROVIDER_PRESETS: ReadonlyArray<AiProviderPreset> = [
  /* ===== 按量 API ===== */
  {
    id: 'deepseek',
    group: 'api',
    monogram: 'DS',
    label: 'DeepSeek',
    desc: '高性价比中文文学与结构化生成',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-flash', 'deepseek-reasoner'],
    protocol: 'chat_completions',
    requiresKey: true,
  },
  {
    id: 'gemini',
    group: 'api',
    monogram: 'GM',
    label: 'Google Gemini',
    desc: 'AI Studio 官方接口，支持 Gemini 2.5 系列',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    protocol: 'chat_completions',
    requiresKey: true,
  },
  {
    id: 'qwen',
    group: 'api',
    monogram: 'QW',
    label: '通义千问 · 百炼',
    desc: '阿里云百炼 OpenAI 兼容接口',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    suggestedModels: ['qwen-plus', 'qwen-max', 'qwen-turbo'],
    protocol: 'chat_completions',
    requiresKey: true,
  },
  {
    id: 'zhipu',
    group: 'api',
    monogram: 'Z',
    label: '智谱 GLM',
    desc: '智谱 BigModel 开放平台',
    defaultBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-plus',
    suggestedModels: ['glm-4-plus', 'glm-4-air', 'glm-4-flash'],
    protocol: 'chat_completions',
    requiresKey: true,
  },
  {
    id: 'moonshot',
    group: 'api',
    monogram: 'KM',
    label: 'Kimi · Moonshot',
    desc: '超长上下文小说续写与审校',
    defaultBaseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-32k',
    suggestedModels: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
    protocol: 'chat_completions',
    requiresKey: true,
  },
  {
    id: 'siliconflow',
    group: 'api',
    monogram: 'SF',
    label: '硅基流动',
    desc: '国内直连 DeepSeek / Qwen 开源模型',
    defaultBaseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-72B-Instruct',
    suggestedModels: ['Qwen/Qwen2.5-72B-Instruct', 'deepseek-ai/DeepSeek-V3'],
    protocol: 'chat_completions',
    requiresKey: true,
  },
  {
    id: 'openai',
    group: 'api',
    monogram: 'OA',
    label: 'OpenAI',
    desc: 'GPT-4o / GPT-4.1 官方或中转接口',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    protocol: 'chat_completions',
    requiresKey: true,
  },
  {
    id: 'openrouter',
    group: 'api',
    monogram: 'OR',
    label: 'OpenRouter',
    desc: '一站式聚合 Claude / Gemini / GPT 模型',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    suggestedModels: [
      'google/gemini-2.5-flash',
      'anthropic/claude-3.7-sonnet',
      'openai/gpt-4o-mini',
    ],
    protocol: 'chat_completions',
    requiresKey: true,
  },

  /* ===== 订阅（本机官方 CLI 只读沙箱） ===== */
  {
    id: 'codex_cli',
    group: 'subscription',
    monogram: 'CX',
    label: 'ChatGPT (Codex)',
    desc: '通过本机官方 Codex CLI 使用 ChatGPT Plus/Pro 订阅额度',
    defaultBaseUrl: '',
    defaultModel: 'gpt-5-codex',
    suggestedModels: ['gpt-5-codex', 'gpt-5', 'codex-mini-latest'],
    protocol: 'codex_cli',
    requiresKey: false,
    cliTool: 'codex',
    installHint: 'npm i -g @openai/codex && codex login',
  },
  {
    id: 'gemini_cli',
    group: 'subscription',
    monogram: 'GC',
    label: 'Google Gemini (CLI)',
    desc: '通过本机官方 Gemini CLI 使用 Google 账号订阅额度',
    defaultBaseUrl: '',
    defaultModel: 'gemini-2.5-pro',
    suggestedModels: ['gemini-2.5-pro', 'gemini-2.5-flash'],
    protocol: 'gemini_cli',
    requiresKey: false,
    cliTool: 'gemini',
    installHint: 'npm i -g @google/gemini-cli && gemini',
  },
  {
    id: 'codex',
    group: 'subscription',
    monogram: 'RP',
    label: 'OpenAI Codex (API)',
    desc: 'Responses API 协议，适配 gpt-5-codex / 中转站',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5-codex',
    suggestedModels: ['gpt-5-codex', 'codex-mini-latest', 'gpt-4.1'],
    protocol: 'openai_responses',
    requiresKey: true,
  },

  /* ===== 本地与自定义 / 内网中转 ===== */
  {
    id: 'ollama',
    group: 'local',
    monogram: 'OL',
    label: '本地 Ollama',
    desc: '纯本地离线大模型，无需 API Key',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    suggestedModels: ['qwen2.5:7b', 'qwen2.5:14b', 'llama3.1:8b'],
    protocol: 'chat_completions',
    requiresKey: false,
  },
  {
    id: 'custom',
    group: 'local',
    monogram: 'CU',
    label: '自定义 / 内网中转站',
    desc: '兼容任意 OpenAI / Responses / Gemini 中转网关',
    defaultBaseUrl: '',
    defaultModel: '',
    suggestedModels: [],
    protocol: 'chat_completions',
    requiresKey: false,
  },
];

export interface AiProviderConfig {
  providerPreset: AiProviderPresetId;
  protocol: AiApiProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  allowInsecureTls?: boolean;
}

export interface AiRequestLogEntry {
  id: number;
  timestamp: number;
  action: string;
  method: 'GET' | 'POST' | 'CLI';
  url: string;
  protocol: string;
  model: string;
  status: number | null;
  durationMs: number;
  ok: boolean;
  error?: string;
  responsePreview?: string;
}

const STORAGE_KEY = 'inkisle_ai_config_v1';
const LOGS_STORAGE_KEY = 'inkisle_ai_logs_v1';

function loadInitialLogs(): AiRequestLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AiRequestLogEntry[]).slice(0, 30) : [];
  } catch {
    return [];
  }
}

function saveLogs(logs: AiRequestLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(logs.slice(0, 30)));
  } catch {
    // 忽略本地存储配额异常
  }
}

const DEFAULT_CONFIG: AiProviderConfig = {
  providerPreset: 'deepseek',
  protocol: 'chat_completions',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.85,
  allowInsecureTls: false,
};

function isValidProtocol(v: unknown): v is AiApiProtocol {
  return (
    v === 'chat_completions' ||
    v === 'openai_responses' ||
    v === 'gemini_native' ||
    v === 'codex_cli' ||
    v === 'gemini_cli'
  );
}

function loadInitialConfig(): AiProviderConfig {
  if (typeof window === 'undefined') return DEFAULT_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AiProviderConfig>;
    const validPreset = AI_PROVIDER_PRESETS.some(
      (p) => p.id === parsed.providerPreset,
    )
      ? (parsed.providerPreset as AiProviderPresetId)
      : DEFAULT_CONFIG.providerPreset;
    return {
      providerPreset: validPreset,
      protocol: isValidProtocol(parsed.protocol)
        ? parsed.protocol
        : 'chat_completions',
      baseUrl:
        typeof parsed.baseUrl === 'string'
          ? parsed.baseUrl
          : DEFAULT_CONFIG.baseUrl,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model:
        typeof parsed.model === 'string'
          ? parsed.model
          : DEFAULT_CONFIG.model,
      temperature:
        typeof parsed.temperature === 'number' &&
        Number.isFinite(parsed.temperature)
          ? Math.max(0, Math.min(1.5, parsed.temperature))
          : DEFAULT_CONFIG.temperature,
      allowInsecureTls: Boolean(parsed.allowInsecureTls),
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function saveConfig(config: AiProviderConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // 忽略本地存储配额异常
  }
}

interface AiStoreState {
  config: AiProviderConfig;
  logs: AiRequestLogEntry[];
  applyPreset: (presetId: AiProviderPresetId) => void;
  updateConfig: (patch: Partial<AiProviderConfig>) => void;
  resetConfig: () => void;
  appendLog: (entry: Omit<AiRequestLogEntry, 'id' | 'timestamp'>) => void;
  clearLogs: () => void;
}

export const useAiStore = create<AiStoreState>()(
  immer((set, get) => ({
    config: loadInitialConfig(),
    logs: loadInitialLogs(),

    applyPreset: (presetId) => {
      const preset = AI_PROVIDER_PRESETS.find((p) => p.id === presetId);
      set((draft) => {
        draft.config.providerPreset = presetId;
        if (preset && presetId !== 'custom') {
          draft.config.protocol = preset.protocol;
          draft.config.baseUrl = preset.defaultBaseUrl;
          draft.config.model = preset.defaultModel;
        }
      });
      saveConfig(get().config);
    },

    updateConfig: (patch) => {
      set((draft) => {
        if (patch.providerPreset !== undefined) {
          draft.config.providerPreset = patch.providerPreset;
        }
        if (patch.protocol !== undefined) {
          draft.config.protocol = patch.protocol;
        }
        if (patch.baseUrl !== undefined) {
          draft.config.baseUrl = patch.baseUrl;
        }
        if (patch.apiKey !== undefined) {
          draft.config.apiKey = patch.apiKey;
        }
        if (patch.model !== undefined) {
          draft.config.model = patch.model;
        }
        if (patch.temperature !== undefined) {
          draft.config.temperature = Math.max(
            0,
            Math.min(1.5, patch.temperature),
          );
        }
        if (patch.allowInsecureTls !== undefined) {
          draft.config.allowInsecureTls = patch.allowInsecureTls;
        }
      });
      saveConfig(get().config);
    },

    resetConfig: () => {
      set((draft) => {
        draft.config = { ...DEFAULT_CONFIG };
      });
      saveConfig(get().config);
    },

    appendLog: (entry) => {
      set((draft) => {
        draft.logs.unshift({
          ...entry,
          id: Date.now() + Math.floor(Math.random() * 1000),
          timestamp: Date.now(),
        });
        if (draft.logs.length > 30) {
          draft.logs = draft.logs.slice(0, 30);
        }
      });
      saveLogs(get().logs);
    },

    clearLogs: () => {
      set((draft) => {
        draft.logs = [];
      });
      saveLogs([]);
    },
  })),
);
