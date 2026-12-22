import { invoke } from '@tauri-apps/api/core';
import { useAiStore, type AiProviderConfig } from '@/stores/aiStore';
import type {
  MapBrushKind,
  MapPoint,
  MapShapeKind,
  MapStampInstance,
  MapStroke,
  MapTextLabel,
} from '@/stores/mapDrawingStore';

export type AiNamingTargetKind = 'character' | 'location' | 'lore' | 'title';

export type AiNamingStyle =
  | '古典仙侠'
  | '西方奇幻'
  | '现代都市'
  | '赛博科幻'
  | '悬疑克苏鲁'
  | '莫兰迪文艺';

export interface AiNameCandidate {
  name: string;
  meaning: string;
  tags: string[];
}

export interface AiMapBlueprint {
  title: string;
  summary: string;
  strokes: Array<Omit<MapStroke, 'id'>>;
  stamps: Array<Omit<MapStampInstance, 'id'>>;
  labels: Array<Omit<MapTextLabel, 'id'>>;
  hidePresetLand: boolean;
}

export interface AiOutlineBeat {
  volumeName: string;
  title: string;
  summary: string;
  hook: string;
}

export type AiContinueDirection =
  | '自然顺承推进'
  | '心理与环境细描'
  | '对话冲突拉满'
  | '埋下悬念钩子'
  | '节奏加快转折';

export type AiContinueLength = 'short' | 'medium' | 'long';

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OpenAiChatResponse {
  choices?: Array<{
    text?: string;
    message?: {
      content?: string | Array<{ type?: string; text?: string }> | null;
      reasoning_content?: string | null;
    };
    delta?: {
      content?: string | null;
    };
  }>;
  output_text?: string;
  output?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      text?: string;
    }>;
  }>;
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

const VALID_BRUSHES = new Set<MapBrushKind>([
  'land',
  'river',
  'lake',
  'road',
  'border',
  'ink',
  'wash',
]);

const VALID_SHAPES = new Set<MapShapeKind>([
  'freehand',
  'line',
  'rect',
  'circle',
]);

const VALID_BUILTIN_ASSETS = new Set<string>([
  'mountain',
  'peaks',
  'pine_forest',
  'grove',
  'volcano',
  'waves',
  'castle',
  'village',
  'lighthouse',
  'ruins',
  'ship',
  'compass',
]);

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function normalizeEndpoint(
  baseUrl: string,
  protocol: AiProviderConfig['protocol'],
  model: string,
): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('请先在「模型接口配置」中填写 API Base URL。');
  }
  if (protocol === 'openai_responses') {
    if (trimmed.endsWith('/responses')) return trimmed;
    return `${trimmed}/responses`;
  }
  if (protocol === 'gemini_native') {
    if (trimmed.includes(':generateContent')) return trimmed;
    const cleanModel = model.replace(/^models\//, '');
    return `${trimmed}/models/${encodeURIComponent(cleanModel)}:generateContent`;
  }
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

function extractTextFromResponse(data: OpenAiChatResponse | null): string {
  if (!data) return '';
  // 1. OpenAI Chat Completions（兼容字符串、分段数组、推理模型回退、legacy text）
  const firstChoice = data.choices?.[0];
  if (firstChoice) {
    const rawContent = firstChoice.message?.content;
    if (typeof rawContent === 'string' && rawContent.trim()) {
      return rawContent.trim();
    }
    if (Array.isArray(rawContent)) {
      const joined = rawContent
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (joined) return joined;
    }
    if (typeof firstChoice.text === 'string' && firstChoice.text.trim()) {
      return firstChoice.text.trim();
    }
    if (
      typeof firstChoice.message?.reasoning_content === 'string' &&
      firstChoice.message.reasoning_content.trim()
    ) {
      return firstChoice.message.reasoning_content.trim();
    }
  }
  // 2. OpenAI Responses API (Codex / gpt-5-codex)
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data.output)) {
    const chunks: string[] = [];
    for (const item of data.output) {
      if (!Array.isArray(item.content)) continue;
      for (const part of item.content) {
        if (typeof part.text === 'string' && part.text.trim()) {
          chunks.push(part.text.trim());
        }
      }
    }
    if (chunks.length > 0) return chunks.join('\n').trim();
  }
  // 3. Google Gemini Native generateContent
  const gemParts = data.candidates?.[0]?.content?.parts;
  if (Array.isArray(gemParts)) {
    const text = gemParts
      .map((p) => (typeof p.text === 'string' ? p.text : ''))
      .join('')
      .trim();
    if (text) return text;
  }
  return '';
}

function tryExtractFromSseBody(rawBody: string): string {
  if (!rawBody.includes('data:')) return '';
  const chunks: string[] = [];
  for (const line of rawBody.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const obj = JSON.parse(payload) as OpenAiChatResponse;
      const delta = obj.choices?.[0]?.delta?.content;
      if (typeof delta === 'string') {
        chunks.push(delta);
        continue;
      }
      const extracted = extractTextFromResponse(obj);
      if (extracted) chunks.push(extracted);
    } catch {
      // 忽略非 JSON SSE 行
    }
  }
  return chunks.join('').trim();
}

function isTauriDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

interface HttpBridgeResult {
  status: number;
  body: string;
}

async function sendAiHttp(params: {
  action: string;
  protocol: string;
  model: string;
  method: 'GET' | 'POST';
  url: string;
  headers: Record<string, string>;
  body?: string;
  allowInsecureTls?: boolean;
}): Promise<HttpBridgeResult> {
  const startedAt = Date.now();
  const logIt = (
    status: number | null,
    ok: boolean,
    error?: string,
    preview?: string,
  ) => {
    useAiStore.getState().appendLog({
      action: params.action,
      method: params.method,
      url: params.url,
      protocol: params.protocol,
      model: params.model,
      status,
      durationMs: Date.now() - startedAt,
      ok,
      error,
      responsePreview: preview ? preview.slice(0, 800) : undefined,
    });
  };

  if (isTauriDesktop()) {
    try {
      const res = await invoke<HttpBridgeResult>('ai_http_request', {
        method: params.method,
        url: params.url,
        headers: params.headers,
        body: params.body ?? null,
        allowInsecure: Boolean(params.allowInsecureTls),
      });
      const ok = res.status >= 200 && res.status < 300;
      logIt(res.status, ok, ok ? undefined : `HTTP ${res.status}`, res.body);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logIt(null, false, msg);
      throw new Error(msg);
    }
  }

  let response: Response;
  try {
    response = await fetch(params.url, {
      method: params.method,
      headers: params.headers,
      body: params.body,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    const friendly = `网络请求失败（浏览器预览模式可能受跨域 CORS 限制，建议使用桌面端或确认中转站已开启 CORS）：${detail}`;
    logIt(null, false, friendly);
    throw new Error(friendly);
  }
  const text = await response.text();
  const ok = response.status >= 200 && response.status < 300;
  logIt(response.status, ok, ok ? undefined : `HTTP ${response.status}`, text);
  return { status: response.status, body: text };
}

export async function fetchAvailableModels(
  config: AiProviderConfig,
): Promise<string[]> {
  const trimmed = config.baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('请先填写 API Base URL 后再拉取模型列表。');
  }

  const protocol = config.protocol ?? 'chat_completions';
  // 去掉可能误填的 /chat/completions 或 /responses 后缀
  const rootBase = trimmed
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/responses$/i, '');

  const url = `${rootBase}/models`;
  const headers: Record<string, string> = {};
  if (config.apiKey.trim()) {
    if (protocol === 'gemini_native') {
      headers['x-goog-api-key'] = config.apiKey.trim();
    } else {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }
  }

  const res = await sendAiHttp({
    action: '拉取模型列表',
    protocol,
    model: config.model || '-',
    method: 'GET',
    url,
    headers,
    allowInsecureTls: config.allowInsecureTls,
  });
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    // 非 JSON
  }

  if (res.status < 200 || res.status >= 300) {
    const errMsg =
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as { error?: { message?: string } }).error?.message ===
        'string'
        ? (parsed as { error: { message: string } }).error.message
        : `HTTP ${res.status}`;
    throw new Error(`拉取模型列表失败：${errMsg}`);
  }

  const ids = new Set<string>();
  const collect = (arr: unknown[]) => {
    for (const item of arr) {
      if (typeof item === 'string' && item.trim()) {
        ids.add(item.trim().replace(/^models\//, ''));
      } else if (typeof item === 'object' && item !== null) {
        const obj = item as Record<string, unknown>;
        const rawId =
          typeof obj.id === 'string'
            ? obj.id
            : typeof obj.name === 'string'
              ? obj.name
              : '';
        if (rawId.trim()) {
          ids.add(rawId.trim().replace(/^models\//, ''));
        }
      }
    }
  };

  if (Array.isArray(parsed)) {
    collect(parsed);
  } else if (typeof parsed === 'object' && parsed !== null) {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.data)) collect(obj.data);
    if (Array.isArray(obj.models)) collect(obj.models);
  }

  const list = Array.from(ids).sort((a, b) => a.localeCompare(b));
  if (list.length === 0) {
    throw new Error('接口已响应，但未返回可识别的模型列表字段（data / models）。');
  }
  return list;
}

export interface AiCliDetectResult {
  found: boolean;
  version: string | null;
  detail: string;
}

export async function detectLocalAiCli(
  tool: 'codex' | 'gemini',
): Promise<AiCliDetectResult> {
  if (!isTauriDesktop()) {
    return {
      found: false,
      version: null,
      detail: '浏览器预览模式无法调用本机 CLI，请使用 InkIsle 桌面端。',
    };
  }
  try {
    return await invoke<AiCliDetectResult>('ai_cli_detect', { tool });
  } catch (err) {
    return {
      found: false,
      version: null,
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function callOpenAiCompatibleChat(
  config: AiProviderConfig,
  messages: ChatMessage[],
  options?: {
    maxTokens?: number;
    temperature?: number;
    action?: string;
    expectJson?: boolean;
  },
): Promise<string> {
  const protocol = config.protocol ?? 'chat_completions';

  // 本机官方 Codex CLI / Gemini CLI 沙箱直连模式
  if (protocol === 'codex_cli' || protocol === 'gemini_cli') {
    const tool = protocol === 'codex_cli' ? 'codex' : 'gemini';
    const startedAt = Date.now();
    if (!isTauriDesktop()) {
      throw new Error(
        `浏览器预览模式无法调用本机 ${tool} CLI，请打开 InkIsle 桌面端使用订阅模式。`,
      );
    }
    const combinedPrompt = messages
      .map((m) =>
        m.role === 'system'
          ? `[系统要求]\n${m.content}`
          : m.role === 'assistant'
            ? `[助手]\n${m.content}`
            : `[用户指令]\n${m.content}`,
      )
      .join('\n\n');
    try {
      const reply = await invoke<string>('ai_cli_run', {
        tool,
        model: config.model.trim() || null,
        prompt: combinedPrompt,
      });
      useAiStore.getState().appendLog({
        action: options?.action ?? 'CLI 生成',
        method: 'CLI',
        url: `local://${tool}-cli (read-only sandbox)`,
        protocol,
        model: config.model.trim() || 'default',
        status: 0,
        durationMs: Date.now() - startedAt,
        ok: true,
        responsePreview: reply.slice(0, 260),
      });
      return reply;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useAiStore.getState().appendLog({
        action: options?.action ?? 'CLI 生成',
        method: 'CLI',
        url: `local://${tool}-cli (read-only sandbox)`,
        protocol,
        model: config.model.trim() || 'default',
        status: null,
        durationMs: Date.now() - startedAt,
        ok: false,
        error: msg,
      });
      throw new Error(msg);
    }
  }

  const model = config.model.trim();
  if (!model) {
    throw new Error('请先在「模型接口配置」中填写模型名称（如 gemini-2.5-flash / gpt-5-codex）。');
  }
  const endpoint = normalizeEndpoint(config.baseUrl, protocol, model);
  const noKeyPresets = new Set(['ollama', 'custom', 'codex_cli', 'gemini_cli']);
  const needsKey = !noKeyPresets.has(config.providerPreset);
  if (needsKey && !config.apiKey.trim()) {
    throw new Error(
      '尚未配置 API Key。请先切到「模型接口配置」填入密钥（或切换为本地订阅桥接），也可先点击「离线试玩」。',
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    if (protocol === 'gemini_native') {
      headers['x-goog-api-key'] = config.apiKey.trim();
    } else {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }
  }

  const isReasoningOrHybridModel =
    /deepseek|reasoner|\br1\b|think|\bo1\b|\bo3\b|qwq|glm-z1/i.test(model);
  const expectJson = Boolean(options?.expectJson);
  const baseMaxTokens = options?.maxTokens ?? 4096;
  const maxTokens =
    isReasoningOrHybridModel || expectJson
      ? Math.max(baseMaxTokens, 8192)
      : baseMaxTokens;
  const temperature = options?.temperature ?? config.temperature;

  const buildPayload = (
    useJsonMode: boolean,
    tokenLimit = maxTokens,
  ): Record<string, unknown> => {
    if (protocol === 'openai_responses') {
      const sysMsg = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n');
      const inputMsgs = messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));
      return {
        model,
        instructions: sysMsg || undefined,
        input: inputMsgs.length === 1 ? inputMsgs[0]!.content : inputMsgs,
        max_output_tokens: tokenLimit,
        stream: false,
      };
    }
    if (protocol === 'gemini_native') {
      const sysMsg = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n');
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));
      return {
        ...(sysMsg
          ? { systemInstruction: { parts: [{ text: sysMsg }] } }
          : {}),
        contents,
        generationConfig: {
          temperature,
          maxOutputTokens: tokenLimit,
          ...(useJsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      };
    }
    return {
      model,
      messages,
      temperature,
      max_tokens: tokenLimit,
      stream: false,
      ...(useJsonMode ? { response_format: { type: 'json_object' } } : {}),
    };
  };

  let activeJsonMode = expectJson;
  let res = await sendAiHttp({
    action: options?.action ?? '对话生成',
    protocol,
    model,
    method: 'POST',
    url: endpoint,
    headers,
    body: JSON.stringify(buildPayload(activeJsonMode, maxTokens)),
    allowInsecureTls: config.allowInsecureTls,
  });

  // 若部分中转站或旧模型不支持 response_format/json_object，自动降级重试一次
  if (activeJsonMode && (res.status === 400 || res.status === 422)) {
    activeJsonMode = false;
    res = await sendAiHttp({
      action: `${options?.action ?? '对话生成'}（兼容重试）`,
      protocol,
      model,
      method: 'POST',
      url: endpoint,
      headers,
      body: JSON.stringify(buildPayload(false, maxTokens)),
      allowInsecureTls: config.allowInsecureTls,
    });
  }

  let data: OpenAiChatResponse | null = null;
  try {
    data = JSON.parse(res.body) as OpenAiChatResponse;
  } catch {
    // 某些中转站可能强制返回 SSE 流或错误 HTML
  }

  // 若思考型模型（如 deepseek-flash / deepseek-reasoner）思考耗尽 max_tokens 导致 content 为空，自动扩容重试一次
  const isReasoningStarved = (resp: OpenAiChatResponse | null): boolean => {
    const msg = resp?.choices?.[0]?.message;
    if (!msg) return false;
    const hasContent =
      (typeof msg.content === 'string' && msg.content.trim().length > 0) ||
      (Array.isArray(msg.content) && msg.content.length > 0);
    const hasReasoning =
      typeof msg.reasoning_content === 'string' &&
      msg.reasoning_content.trim().length > 0;
    return !hasContent && hasReasoning;
  };

  if (
    res.status >= 200 &&
    res.status < 300 &&
    isReasoningStarved(data) &&
    maxTokens < 16384
  ) {
    res = await sendAiHttp({
      action: `${options?.action ?? '对话生成'}（思考扩容重试）`,
      protocol,
      model,
      method: 'POST',
      url: endpoint,
      headers,
      body: JSON.stringify(buildPayload(activeJsonMode, 16384)),
      allowInsecureTls: config.allowInsecureTls,
    });
    data = null;
    try {
      data = JSON.parse(res.body) as OpenAiChatResponse;
    } catch {
      // 忽略
    }
  }

  if (res.status < 200 || res.status >= 300) {
    const apiErr = data?.error?.message;
    throw new Error(
      apiErr
        ? `模型接口返回错误 (${res.status})：${apiErr}`
        : `模型接口请求失败，状态码 HTTP ${res.status}（可在「请求诊断日志」查看原文）`,
    );
  }

  if (expectJson && isReasoningStarved(data)) {
    throw new Error(
      '思考型模型（如 deepseek-flash / deepseek-reasoner）在思考阶段耗尽了输出上限，未能输出最终 JSON。建议精简补充要求、减少单次生成数量，或切换为非思考模型（如 deepseek-chat）。',
    );
  }

  const content =
    extractTextFromResponse(data) || tryExtractFromSseBody(res.body);
  if (!content) {
    throw new Error(
      '模型已响应但未解析出有效正文（可在「模型与订阅配置 -> 请求诊断日志」查看接口原文并核对协议类型）。',
    );
  }
  return content;
}

export async function testAiConnection(
  config: AiProviderConfig,
): Promise<string> {
  const reply = await callOpenAiCompatibleChat(
    config,
    [
      {
        role: 'system',
        content: '你是一个连通性测试助手，请只回复「连接成功」四个字。',
      },
      { role: 'user', content: '测试连接' },
    ],
    { maxTokens: 512, temperature: 0.1, action: '连通性测试' },
  );
  return reply.slice(0, 40);
}

function stripThinkingBlocks(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .trim();
}

function cleanJsonText(text: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      if (ch === '\n') {
        out += '\\n';
        continue;
      }
      if (ch === '\r') {
        continue;
      }
      if (ch === '\t') {
        out += '\\t';
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') {
        inString = true;
        out += ch;
        continue;
      }
      // 跳过 JSON 外的 // 单行注释
      if (ch === '/' && text[i + 1] === '/') {
        while (i < text.length && text[i] !== '\n') i += 1;
        continue;
      }
      // 跳过 JSON 外的 /* */ 块注释
      if (ch === '/' && text[i + 1] === '*') {
        i += 2;
        while (i < text.length - 1 && !(text[i] === '*' && text[i + 1] === '/')) {
          i += 1;
        }
        i += 1;
        continue;
      }
      out += ch;
    }
  }
  // 去除对象/数组末尾多余逗号
  return out.replace(/,\s*([}\]])/g, '$1').trim();
}

function findBalancedJsonBlocks(text: string): string[] {
  const results: string[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text[i];
    if (open !== '{' && open !== '[') {
      i += 1;
      continue;
    }
    const stack: string[] = [open === '{' ? '}' : ']'];
    let inString = false;
    let escaped = false;
    let j = i + 1;
    while (j < text.length && stack.length > 0) {
      const ch = text[j]!;
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
      } else {
        if (ch === '"') {
          inString = true;
        } else if (ch === '{') {
          stack.push('}');
        } else if (ch === '[') {
          stack.push(']');
        } else if (ch === '}' || ch === ']') {
          if (stack[stack.length - 1] === ch) {
            stack.pop();
          } else {
            break;
          }
        }
      }
      j += 1;
    }
    if (stack.length === 0) {
      results.push(text.slice(i, j));
      i = j;
    } else {
      i += 1;
    }
  }
  return results;
}

function tryRepairTruncatedJson(text: string): unknown | null {
  const firstObj = text.indexOf('{');
  const firstArr = text.indexOf('[');
  const start =
    firstObj >= 0 && firstArr >= 0
      ? Math.min(firstObj, firstArr)
      : Math.max(firstObj, firstArr);
  if (start < 0) return null;
  const slice = cleanJsonText(text.slice(start));
  // 尝试回退到最后一个完整对象结束符 `}` 并补齐未闭合的 `]` / `}`
  let pos = slice.lastIndexOf('}');
  for (let attempts = 0; attempts < 4 && pos > 0; attempts += 1) {
    const candidate = slice.slice(0, pos + 1);
    const stack: string[] = [];
    let inStr = false;
    let esc = false;
    for (let k = 0; k < candidate.length; k += 1) {
      const ch = candidate[k]!;
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') {
        inStr = true;
      } else if (ch === '{') {
        stack.push('}');
      } else if (ch === '[') {
        stack.push(']');
      } else if ((ch === '}' || ch === ']') && stack[stack.length - 1] === ch) {
        stack.pop();
      }
    }
    if (!inStr) {
      const closed = candidate + stack.reverse().join('');
      try {
        return JSON.parse(closed);
      } catch {
        // 继续往前退一个完整对象
      }
    }
    pos = slice.lastIndexOf('}', pos - 1);
  }
  return null;
}

function parseJsonFromAiOutput(
  raw: string,
  actionLabel: string,
  fallbackError: string,
): unknown {
  const cleanedRaw = stripThinkingBlocks(raw);
  const candidates: string[] = [];

  // 1. 优先提取所有 Markdown 代码块（从最后一个往前试，因为模型常把最终结果放最后）
  const fenceRegex = /```(?:json)?\s*([\s\S]*?)```/gi;
  const fencedBlocks: string[] = [];
  let match: RegExpExecArray | null = fenceRegex.exec(cleanedRaw);
  while (match) {
    if (match[1]?.trim()) fencedBlocks.push(match[1].trim());
    match = fenceRegex.exec(cleanedRaw);
  }
  for (let idx = fencedBlocks.length - 1; idx >= 0; idx -= 1) {
    candidates.push(fencedBlocks[idx]!);
  }

  // 2. 用带字符串感知的括号匹配提取所有完整 JSON 块（从后往前）
  const balanced = findBalancedJsonBlocks(cleanedRaw);
  for (let idx = balanced.length - 1; idx >= 0; idx -= 1) {
    candidates.push(balanced[idx]!);
  }

  // 3. 兜底：整段去首尾空白
  if (cleanedRaw) {
    candidates.push(cleanedRaw);
  }

  for (const cand of candidates) {
    try {
      return JSON.parse(cand);
    } catch {
      // 尝试清洗注释、尾逗号与未转义换行
    }
    try {
      return JSON.parse(cleanJsonText(cand));
    } catch {
      // 继续尝试下一个候选
    }
  }

  // 4. 若输出因长度被截断，尝试恢复已完整生成的元素
  const repaired = tryRepairTruncatedJson(cleanedRaw);
  if (repaired !== null) {
    return repaired;
  }

  // 记录解析失败日志到请求诊断日志，方便排查模型实际返回内容
  useAiStore.getState().appendLog({
    action: `${actionLabel} · JSON 解析失败`,
    method: 'POST',
    url: 'local://json-parser',
    protocol: 'json',
    model: useAiStore.getState().config.model || 'unknown',
    status: 200,
    durationMs: 0,
    ok: false,
    error: fallbackError,
    responsePreview: raw.slice(0, 800),
  });

  throw new Error(fallbackError);
}

const TARGET_LABEL: Record<AiNamingTargetKind, string> = {
  character: '小说角色人名',
  location: '世界观地点/地名',
  lore: '势力、器物或核心设定名',
  title: '小说书名或章节标题',
};

export async function generateAiNames(
  config: AiProviderConfig,
  params: {
    targetKind: AiNamingTargetKind;
    style: AiNamingStyle;
    prompt: string;
    count?: number;
  },
): Promise<AiNameCandidate[]> {
  const count = params.count ?? 8;
  const systemPrompt = [
    '你是资深华语小说编辑与世界观命名顾问，擅长起出有文学质感、避免俗套的名字。',
    '请严格输出一个 JSON 对象，不要输出任何多余解释或 Markdown 前后缀。',
    '格式必须为：{"items":[{"name":"名称","meaning":"15~35字寓意与画面感","tags":["标签1","标签2"]}]}',
  ].join('\n');

  const userPrompt = [
    `命名对象：${TARGET_LABEL[params.targetKind]}`,
    `文学风格：${params.style}`,
    `生成数量：${count} 个`,
    params.prompt.trim()
      ? `补充要求：${params.prompt.trim()}`
      : '补充要求：注重音律节奏、辨识度与意象层次，避免烂大街网文套话。',
  ].join('\n');

  const raw = await callOpenAiCompatibleChat(
    config,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    {
      action: 'AI 起名',
      expectJson: true,
      maxTokens: 2000,
    },
  );

  const parsed = parseJsonFromAiOutput(
    raw,
    'AI 起名',
    '模型返回结果未能解析为 JSON（可在「模型与订阅配置 -> 请求诊断日志」查看原文，建议重试或切换为 deepseek-chat）。',
  );

  const rawItems: unknown[] = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { items?: unknown[] }).items)
      ? ((parsed as { items: unknown[] }).items)
      : [];

  const cleaned: AiNameCandidate[] = [];
  for (const item of rawItems) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) continue;
    const meaning =
      typeof obj.meaning === 'string' ? obj.meaning.trim() : '暂无释义';
    const tags = Array.isArray(obj.tags)
      ? obj.tags
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim())
          .slice(0, 3)
      : [];
    cleaned.push({ name, meaning, tags });
  }

  if (cleaned.length === 0) {
    throw new Error('模型返回的名称列表为空，请调整提示词后重试。');
  }
  return cleaned;
}

function sanitizeBlueprint(rawObj: unknown, fallbackTitle: string): AiMapBlueprint {
  if (typeof rawObj !== 'object' || rawObj === null) {
    throw new Error('模型返回的地图蓝图格式无效。');
  }
  const obj = rawObj as Record<string, unknown>;
  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim()
      : fallbackTitle;
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim()
      : 'AI 生成的矢量手绘底图蓝图';

  const strokes: Array<Omit<MapStroke, 'id'>> = [];
  if (Array.isArray(obj.strokes)) {
    for (const rawStroke of obj.strokes) {
      if (typeof rawStroke !== 'object' || rawStroke === null) continue;
      const st = rawStroke as Record<string, unknown>;
      const brush: MapBrushKind =
        typeof st.brush === 'string' &&
        VALID_BRUSHES.has(st.brush as MapBrushKind)
          ? (st.brush as MapBrushKind)
          : 'land';
      const shape: MapShapeKind =
        typeof st.shape === 'string' &&
        VALID_SHAPES.has(st.shape as MapShapeKind)
          ? (st.shape as MapShapeKind)
          : 'freehand';
      const strokeWidth = clamp(
        typeof st.strokeWidth === 'number' ? st.strokeWidth : 5,
        1.5,
        36,
      );
      const points: MapPoint[] = [];
      if (Array.isArray(st.points)) {
        for (const pt of st.points) {
          if (typeof pt === 'object' && pt !== null) {
            const p = pt as Record<string, unknown>;
            if (typeof p.x === 'number' && typeof p.y === 'number') {
              points.push({
                x: Math.round(clamp(p.x, 24, 1176)),
                y: Math.round(clamp(p.y, 24, 696)),
              });
            }
          } else if (
            Array.isArray(pt) &&
            typeof pt[0] === 'number' &&
            typeof pt[1] === 'number'
          ) {
            points.push({
              x: Math.round(clamp(pt[0], 24, 1176)),
              y: Math.round(clamp(pt[1], 24, 696)),
            });
          }
        }
      }
      if (points.length >= 2) {
        strokes.push({
          brush,
          shape,
          points: shape === 'freehand' ? points : [points[0]!, points[points.length - 1]!],
          strokeWidth,
        });
      }
    }
  }

  const stamps: Array<Omit<MapStampInstance, 'id'>> = [];
  if (Array.isArray(obj.stamps)) {
    for (const rawStamp of obj.stamps) {
      if (typeof rawStamp !== 'object' || rawStamp === null) continue;
      const sp = rawStamp as Record<string, unknown>;
      const assetId =
        typeof sp.assetId === 'string' && VALID_BUILTIN_ASSETS.has(sp.assetId)
          ? sp.assetId
          : null;
      if (!assetId) continue;
      if (typeof sp.x !== 'number' || typeof sp.y !== 'number') continue;
      stamps.push({
        assetSource: 'builtin',
        assetId,
        x: Math.round(clamp(sp.x, 40, 1160)),
        y: Math.round(clamp(sp.y, 40, 680)),
        scale: clamp(typeof sp.scale === 'number' ? sp.scale : 1, 0.5, 2.2),
        rotation: clamp(
          typeof sp.rotation === 'number' ? sp.rotation : 0,
          -180,
          180,
        ),
      });
    }
  }

  const labels: Array<Omit<MapTextLabel, 'id'>> = [];
  if (Array.isArray(obj.labels)) {
    for (const rawLabel of obj.labels) {
      if (typeof rawLabel !== 'object' || rawLabel === null) continue;
      const lb = rawLabel as Record<string, unknown>;
      const text = typeof lb.text === 'string' ? lb.text.trim() : '';
      if (!text) continue;
      if (typeof lb.x !== 'number' || typeof lb.y !== 'number') continue;
      labels.push({
        text: text.slice(0, 24),
        x: Math.round(clamp(lb.x, 48, 1152)),
        y: Math.round(clamp(lb.y, 36, 684)),
        fontSize: Math.round(
          clamp(typeof lb.fontSize === 'number' ? lb.fontSize : 15, 11, 28),
        ),
      });
    }
  }

  if (strokes.length === 0 && stamps.length === 0) {
    throw new Error('模型生成的地图蓝图缺少有效地形元素，请补充地形描述后重试。');
  }

  return {
    title,
    summary,
    strokes,
    stamps,
    labels,
    hidePresetLand: true,
  };
}

export async function generateAiMapBlueprint(
  config: AiProviderConfig,
  prompt: string,
): Promise<AiMapBlueprint> {
  const systemPrompt = [
    '你是小说世界观矢量地图设计师。请在 1200×720 的画布坐标系内，输出一份结构化 JSON 地图蓝图，供矢量底图编辑器直接渲染与二次编辑。',
    '严格只输出 JSON，不要输出解释。JSON 结构：',
    '{',
    '  "title": "地图标题",',
    '  "summary": "一句地理格局简述",',
    '  "strokes": [',
    '    { "brush": "land|river|lake|road|border|ink|wash", "shape": "freehand|line|rect|circle", "strokeWidth": 6, "points": [{"x":200,"y":180}, ...] }',
    '  ],',
    '  "stamps": [',
    '    { "assetId": "mountain|peaks|pine_forest|grove|volcano|waves|castle|village|lighthouse|ruins|ship|compass", "x": 400, "y": 300, "scale": 1.1, "rotation": 0 }',
    '  ],',
    '  "labels": [',
    '    { "text": "地名", "x": 400, "y": 335, "fontSize": 15 }',
    '  ]',
    '}',
    '构图规范：',
    '1. land / lake / wash 区域轮廓用 freehand（6~14个点闭合大致轮廓）或 rect / circle（2个对角点）。',
    '2. river / road / border 用 freehand（4~8个顺滑折点）或 line（2个点）。',
    '3. 至少包含 2 块地形或区域（land/wash）、1~2 条水系或道路、6~12 个内置素材贴图（stamps）和 4~8 个地名标注（labels），右下角可放 1 个 compass 罗盘。',
    '4. 坐标严格在 x:[60..1140], y:[60..660] 之间，布局疏朗有留白。',
  ].join('\n');

  const raw = await callOpenAiCompatibleChat(
    config,
    [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `请根据以下场景绘制矢量地图底图：\n${prompt.trim() || '群山环抱的古都，一条大河穿城入海，东岸有松林与古遗迹'}`,
      },
    ],
    { maxTokens: 3200, action: 'AI 绘制地图', expectJson: true },
  );

  const parsed = parseJsonFromAiOutput(
    raw,
    'AI 绘制地图',
    '模型返回的地图蓝图未能解析为 JSON（可在「请求诊断日志」查看原文，建议重试或缩短描述）。',
  );
  return sanitizeBlueprint(parsed, 'AI 矢量地图蓝图');
}

/* ==================== 离线试玩生成器（无 API Key 也能即刻体验） ==================== */

const OFFLINE_NAME_BANK: Record<
  AiNamingTargetKind,
  Record<AiNamingStyle, AiNameCandidate[]>
> = {
  character: {
    古典仙侠: [
      { name: '沈栖云', meaning: '栖息于孤峰云海之间，气质清冷出尘。', tags: ['剑修', '清冷'] },
      { name: '谢青琅', meaning: '青琅玕美玉，温润中带着金石风骨。', tags: ['世家', '温润'] },
      { name: '陆忘机', meaning: '鸥鹭忘机，看淡尘世纷争的隐逸者。', tags: ['隐士', '谋士'] },
      { name: '温知微', meaning: '见微知著，心思细腻通透的医者或掌灯人。', tags: ['医修', '细腻'] },
      { name: '裴照夜', meaning: '孤灯照长夜，背负旧案独行的夜行客。', tags: ['冷冽', '宿命'] },
      { name: '江晚照', meaning: '暮色江面余晖，温柔却藏着离别意象。', tags: ['女主', '苍凉'] },
    ],
    西方奇幻: [
      { name: '艾尔文·灰冠', meaning: '昔日王座的灰烬继承者，克制而骄傲。', tags: ['落魄贵族', '骑士'] },
      { name: '瑟琳娜·霜语', meaning: '能听见极北冰川低语的占星学徒。', tags: ['法师', '神秘'] },
      { name: '卡西安·渡鸦', meaning: '穿梭于雾港与黑市之间的情报掮客。', tags: ['游侠', '狡黠'] },
      { name: '奥蕾莉亚·晨星', meaning: '教会钟楼下的守誓者，信仰与动摇并存。', tags: ['圣殿', '坚定'] },
      { name: '维克托·盐潮', meaning: '历经三次海难仍掌舵的孤僻船长。', tags: ['航海', '沧桑'] },
      { name: '米拉·琥珀', meaning: '收集封存记忆树脂的炼金匠人。', tags: ['炼金', '灵动'] },
    ],
    现代都市: [
      { name: '周砚白', meaning: '留白如宣纸，理性克制的建筑师或律师。', tags: ['克制', '职场'] },
      { name: '林初霁', meaning: '雨雪初晴的澄澈感，温柔有韧劲。', tags: ['治愈', '明亮'] },
      { name: '陈屿安', meaning: '像一座安静的岛屿，给身旁人安定感。', tags: ['沉稳', '内敛'] },
      { name: '许南枝', meaning: '向南而生的枝桠，带着南方湿润气息。', tags: ['文艺', '独立'] },
      { name: '顾闻声', meaning: '善于倾听城市暗流的声音记录者。', tags: ['悬疑', '记者'] },
      { name: '宋知夏', meaning: '盛夏蝉鸣里的炽烈与坦率。', tags: ['明朗', '青春'] },
    ],
    赛博科幻: [
      { name: '零号·苏岚', meaning: '义体编号之外仍保留旧时代姓氏的骇客。', tags: ['义体', '叛逆'] },
      { name: '韩昼', meaning: '在永夜霓虹区寻找白昼的人造人。', tags: ['仿生人', '冷峻'] },
      { name: '程微光', meaning: '低轨空间站维修员，微弱却不熄的信号。', tags: ['宇航', '坚韧'] },
      { name: '诺亚-7', meaning: '记忆被反复擦写七次的深空导航员。', tags: ['深空', '悬疑'] },
      { name: '叶青瓷', meaning: '机械义肢涂装成古瓷釉色的冷面赏金猎人。', tags: ['反差', '赛博'] },
      { name: '陆尘埃', meaning: '在废土数据垃圾场拾荒的解码师。', tags: ['废土', '孤勇'] },
    ],
    悬疑克苏鲁: [
      { name: '沈默川', meaning: '沉默如深潭，曾目睹不可名状潮汐的法医。', tags: ['调查员', '冷静'] },
      { name: '白雾生', meaning: '生于大雾之夜的古籍修复师。', tags: ['民俗', '诡谲'] },
      { name: '钟离朔', meaning: '掌管旧日历法与晦朔交替的守夜人。', tags: ['神秘学', '深沉'] },
      { name: '顾长亭', meaning: '总在驿站与雨夜案件现场现身的旧友。', tags: ['灰色人物', '谜团'] },
      { name: '夏汀兰', meaning: '表面温和的植物学教授，暗中培育异种。', tags: ['双面', '学术'] },
      { name: '黎晦', meaning: '黎明前最晦暗的时刻，游走理智边缘。', tags: ['宿命', '暗黑'] },
    ],
    莫兰迪文艺: [
      { name: '许雾青', meaning: '雾蓝与青瓷交织的低饱和安静气质。', tags: ['淡雅', '慢热'] },
      { name: '沈松烟', meaning: '松烟制墨的沉静，话少却句句有分量。', tags: ['沉静', '书写者'] },
      { name: '林瓷', meaning: '易碎却温润，带着窑火余温的记忆。', tags: ['敏感', '清透'] },
      { name: '程晚舟', meaning: '暮色泊舟，习惯在旁观中记录人间。', tags: ['旅人', '温柔'] },
      { name: '苏折柳', meaning: '习惯告别又总在重逢的旧城画师。', tags: ['怀旧', '浪漫'] },
      { name: '叶灰蓝', meaning: '阴天海面的颜色，忧郁而不失清澈。', tags: ['海边', '诗意'] },
    ],
  },
  location: {
    古典仙侠: [
      { name: '落星渡', meaning: '传说星屑坠入江心的古渡口，常年起薄雾。', tags: ['江畔', '渡口'] },
      { name: '青冥书院', meaning: '建于悬崖松海间的隐世宗门。', tags: ['宗门', '山巅'] },
      { name: '无垢雪原', meaning: '终年封冻、能照见人心的极北冰原。', tags: ['秘境', '雪原'] },
      { name: '长明街', meaning: '彻夜燃着千盏鲸油灯的鬼市坊巷。', tags: ['市井', '夜市'] },
      { name: '沉剑谷', meaning: '万柄残剑插满山壁的古战场遗迹。', tags: ['遗迹', '险地'] },
    ],
    西方奇幻: [
      { name: '灰盐港', meaning: '潮汐退去后会露出白色盐晶的贸易海港。', tags: ['港口', '商业'] },
      { name: '琥珀钟楼', meaning: '每逢整点便回放百年前钟声的旧城地标。', tags: ['城邦', '地标'] },
      { name: '苍穹裂谷', meaning: '横贯大陆中央、常年漂浮浮石的深渊。', tags: ['奇观', '边界'] },
      { name: '白桦修道院', meaning: '藏有禁书卷轴的雪林孤院。', tags: ['秘库', '森林'] },
      { name: '绯红风车原', meaning: '风车叶片染满红土尘埃的边境高地。', tags: ['平原', '边境'] },
    ],
    现代都市: [
      { name: '旧邮局巷', meaning: '保留红砖拱窗与老式信箱的安静街区。', tags: ['老城', '巷弄'] },
      { name: '南岸灯塔公园', meaning: '城市边缘看跨海大桥落日的偏僻海堤。', tags: ['海滨', '约会'] },
      { name: '云杉路 17 号', meaning: '藏在梧桐影里的二手书店兼深夜咖啡馆。', tags: ['地标', '日常'] },
      { name: '镜湖高架', meaning: '雨夜车灯倒映如长河的城市动脉。', tags: ['夜景', '交通'] },
      { name: '雾港旧码头', meaning: '废弃集装箱改造成的地下音乐与画廊区。', tags: ['工业风', '秘密'] },
    ],
    赛博科幻: [
      { name: '第九环轨站', meaning: '悬浮在大气层边缘的自由贸易环形港口。', tags: ['轨道', '枢纽'] },
      { name: '霓虹雨井', meaning: '层叠摩天楼底部终年不见天日的下城区。', tags: ['下城区', '赛博'] },
      { name: '硅砂废墟', meaning: '被太阳风暴熔成玻璃晶体的旧数据中心。', tags: ['废土', '遗迹'] },
      { name: '白鲸穹顶', meaning: '模拟海洋生态的富人区透明恒温穹顶。', tags: ['上城区', '奇观'] },
      { name: '深蓝算力海', meaning: '沉没于海底冷却的巨型服务器矩阵群。', tags: ['禁区', '科技'] },
    ],
    悬疑克苏鲁: [
      { name: '雾钟镇', meaning: '大雾升起时会多出一声钟响的沿海小镇。', tags: ['海镇', '怪谈'] },
      { name: '晦日疗养院', meaning: '坐落在孤岛礁石上的废弃维多利亚建筑。', tags: ['孤岛', '密室'] },
      { name: '黑潮灯塔', meaning: '灯光只在无月之夜自行亮起的古老灯塔。', tags: ['海蚀', '诡秘'] },
      { name: '沉钟湖', meaning: '湖底淹没着整座旧村落与教堂尖顶。', tags: ['水域', '往事'] },
      { name: '无门档案室', meaning: '只在特定午夜走廊尽头出现的灰尘房间。', tags: ['异空间', '线索'] },
    ],
    莫兰迪文艺: [
      { name: '青瓷湾', meaning: '海水在阴天呈现灰绿釉色的小渔湾。', tags: ['海湾', '静谧'] },
      { name: '松烟渡', meaning: '秋日薄雾笼罩的木质小码头。', tags: ['水乡', '诗意'] },
      { name: '纸鸢山坡', meaning: '风起时总能看见远处城廓的草坡。', tags: ['高地', '怀旧'] },
      { name: '停云书肆', meaning: '只卖绝版诗集与旧地图的巷尾小店。', tags: ['书店', '人文'] },
      { name: '霜降站', meaning: '海边铁道线上最后一座无人值守小站。', tags: ['铁道', '离别'] },
    ],
  },
  lore: {
    古典仙侠: [
      { name: '听潮阁', meaning: '以潮汐节律推演天机的隐秘情报组织。', tags: ['势力', '天机'] },
      { name: '折雪剑', meaning: '剑身轻如霜片，出鞘时落雪无声。', tags: ['法宝', '剑'] },
      { name: '借命灯', meaning: '燃尽一寸灯芯可换三刻故人回魂的禁器。', tags: ['禁物', '代价'] },
      { name: '九重墨印', meaning: '封印上古妖兽的九枚青铜印信。', tags: ['伏笔', '契约'] },
    ],
    西方奇幻: [
      { name: '灰烬议会', meaning: '由历代卸任大法师组成的幕后仲裁团。', tags: ['组织', '权谋'] },
      { name: '潮汐星盘', meaning: '能指向失落岛屿真实坐标的黄铜仪器。', tags: ['圣物', '航海'] },
      { name: '无声誓约', meaning: '一旦违背便会逐渐失去声音的古老魔咒。', tags: ['法则', '代价'] },
      { name: '秘银邮差会', meaning: '无论战火与风暴必达的跨国信使行会。', tags: ['行会', '中立'] },
    ],
    现代都市: [
      { name: '夜航电台', meaning: '只在凌晨两点播报失物与秘密的匿名频道。', tags: ['线索', '媒介'] },
      { name: '旧城改造备忘录', meaning: '藏着十年前失踪案真相的泛黄工程档案。', tags: ['关键物', '悬疑'] },
      { name: '白噪音俱乐部', meaning: '失眠者交换记忆片段的地下聚会。', tags: ['组织', '都市'] },
      { name: '双面怀表', meaning: '正面走现世时间，背面停在某年雨夜。', tags: ['信物', '羁绊'] },
    ],
    赛博科幻: [
      { name: '记忆典当行', meaning: '将痛苦记忆封装成芯片交易的灰色机构。', tags: ['势力', '设定'] },
      { name: '零延迟神经桥', meaning: '允许两人共享感官但会模糊自我边界的接口。', tags: ['科技', '隐患'] },
      { name: '幽灵协议 09', meaning: '沉睡在城市电网底层的自我觉醒 AI 协议。', tags: ['核心谜团', 'AI'] },
      { name: '星尘税', meaning: '向所有近地轨道居民征收的氧气与重力税。', tags: ['世界观', '冲突'] },
    ],
    悬疑克苏鲁: [
      { name: '潮汐纪年录', meaning: '记录每次海水倒灌与失踪名单的羊皮手稿。', tags: ['典籍', '禁忌'] },
      { name: '盐蚀症', meaning: '患者皮肤逐渐析出细盐并听见海浪低语的怪病。', tags: ['异变', '诅咒'] },
      { name: '守灯人同盟', meaning: '世代轮流看守海底裂隙的秘密家族联盟。', tags: ['密教', '传承'] },
      { name: '无影镜', meaning: '照不出持镜人，却能映出身后旧影的古镜。', tags: ['诡物', '关键'] },
    ],
    莫兰迪文艺: [
      { name: '松烟手札', meaning: '跨越三代人接力写满批注的旧笔记本。', tags: ['信物', '时间'] },
      { name: '潮汐信箱', meaning: '退潮时才能走近投递的礁石铁箱。', tags: ['意象', '浪漫'] },
      { name: '未寄出的明信片', meaning: '串联全书所有人物错身而过的线索。', tags: ['伏笔', '书信'] },
      { name: '雾色胶片', meaning: '冲洗后总多出一个背影的过期反转片。', tags: ['记忆', '悬念'] },
    ],
  },
  title: {
    古典仙侠: [
      { name: '《潮汐与灰烬》', meaning: '宏大沧桑与余温并存的长篇书名。', tags: ['史诗', '克制'] },
      { name: '《渡雾记》', meaning: '行旅感与志怪气息兼备，留白充足。', tags: ['志怪', '行旅'] },
      { name: '《折雪问剑》', meaning: '意象凌厉干净，适合古风武侠/仙侠。', tags: ['江湖', '剑意'] },
      { name: '《长明灯下无故人》', meaning: '宿命感强烈，适合作为卷名或章节名。', tags: ['卷名', '沧桑'] },
    ],
    西方奇幻: [
      { name: '《灰盐与星盘》', meaning: '航海贸易与古老预言的双重意象。', tags: ['航海', '史诗'] },
      { name: '《琥珀钟声停摆之夜》', meaning: '极强画面感与悬念，适合开篇或书名。', tags: ['悬念', '城邦'] },
      { name: '《无冠者的冬天》', meaning: '冷峻庄重，适合权谋与北方战役线。', tags: ['权谋', '冷峻'] },
      { name: '《沉没群岛的最后信使》', meaning: '冒险感十足，聚焦小人物的孤勇。', tags: ['冒险', '温暖'] },
    ],
    现代都市: [
      { name: '《慢于潮汐》', meaning: '细腻温柔，适合都市情感与成长题材。', tags: ['文艺', '克制'] },
      { name: '《凌晨两点的旧邮局》', meaning: '带有一点奇幻与治愈的都市群像感。', tags: ['群像', '治愈'] },
      { name: '《在雨季结束前抵达》', meaning: '时间紧迫感与青春气息交织。', tags: ['青春', '时间'] },
      { name: '《城市失眠地图》', meaning: '适合多线并行的现代切片故事。', tags: ['多线', '都市'] },
    ],
    赛博科幻: [
      { name: '《霓虹雨落第九环》', meaning: '空间层次分明，赛博氛围浓郁。', tags: ['赛博', '空间'] },
      { name: '《典当记忆的第七年》', meaning: '直指核心设定与时间悬念。', tags: ['悬疑', '科幻'] },
      { name: '《白鲸穹顶之外》', meaning: '暗示阶层隔阂与探索未知的冲动。', tags: ['反乌托邦', '探索'] },
      { name: '《零延迟心跳》', meaning: '冰冷科技与滚烫人性的碰撞。', tags: ['情感', '近未来'] },
    ],
    悬疑克苏鲁: [
      { name: '《雾钟响起第十三声》', meaning: '规则怪谈与海滨秘境的强悬念感。', tags: ['悬疑', '海镇'] },
      { name: '《盐蚀之海》', meaning: '简短冷冽，极具不可名状的压迫感。', tags: ['克苏鲁', '冷峻'] },
      { name: '《无门档案》', meaning: '单元剧或调查员笔记体首选。', tags: ['单元剧', '探案'] },
      { name: '《灯塔不照归途》', meaning: '充满孤立无援与宿命反转意味。', tags: ['孤岛', '反转'] },
    ],
    莫兰迪文艺: [
      { name: '《青瓷色的海雾》', meaning: '柔和低饱和的色彩通感，极富诗意。', tags: ['诗意', '色彩'] },
      { name: '《停云札记》', meaning: '典雅清淡，适合散文感或书信体小说。', tags: ['清雅', '札记'] },
      { name: '《霜降那趟慢车》', meaning: '时间流逝与怀旧气息扑面而来。', tags: ['怀旧', '行旅'] },
      { name: '《我们曾共享一座岛》', meaning: '私密而克制的情感共鸣。', tags: ['情感', '温柔'] },
    ],
  },
};

export function generateOfflineDemoNames(params: {
  targetKind: AiNamingTargetKind;
  style: AiNamingStyle;
}): AiNameCandidate[] {
  return OFFLINE_NAME_BANK[params.targetKind][params.style];
}

export function generateOfflineDemoMapBlueprint(
  prompt: string,
): AiMapBlueprint {
  const text = prompt.trim();

  if (text.includes('岛') || text.includes('海') || text.includes('航')) {
    return {
      title: '三岛群礁与灯塔航路',
      summary: '主岛港湾与南北双礁呈三角守望，航道串联灯塔与古代沉船遗迹。',
      hidePresetLand: true,
      strokes: [
        {
          brush: 'land',
          shape: 'freehand',
          strokeWidth: 7,
          points: [
            { x: 240, y: 210 },
            { x: 380, y: 150 },
            { x: 540, y: 195 },
            { x: 575, y: 340 },
            { x: 470, y: 445 },
            { x: 295, y: 420 },
            { x: 215, y: 315 },
            { x: 240, y: 210 },
          ],
        },
        {
          brush: 'land',
          shape: 'freehand',
          strokeWidth: 6,
          points: [
            { x: 740, y: 175 },
            { x: 895, y: 150 },
            { x: 965, y: 255 },
            { x: 890, y: 345 },
            { x: 760, y: 310 },
            { x: 740, y: 175 },
          ],
        },
        {
          brush: 'land',
          shape: 'circle',
          strokeWidth: 6,
          points: [
            { x: 670, y: 455 },
            { x: 880, y: 605 },
          ],
        },
        {
          brush: 'road',
          shape: 'freehand',
          strokeWidth: 4,
          points: [
            { x: 525, y: 315 },
            { x: 635, y: 270 },
            { x: 765, y: 255 },
          ],
        },
        {
          brush: 'road',
          shape: 'freehand',
          strokeWidth: 4,
          points: [
            { x: 475, y: 415 },
            { x: 590, y: 495 },
            { x: 705, y: 525 },
          ],
        },
        {
          brush: 'border',
          shape: 'line',
          strokeWidth: 3.5,
          points: [
            { x: 630, y: 80 },
            { x: 630, y: 645 },
          ],
        },
      ],
      stamps: [
        { assetSource: 'builtin', assetId: 'peaks', x: 350, y: 235, scale: 1.25, rotation: 0 },
        { assetSource: 'builtin', assetId: 'pine_forest', x: 310, y: 345, scale: 1.05, rotation: 0 },
        { assetSource: 'builtin', assetId: 'castle', x: 465, y: 315, scale: 1.15, rotation: 0 },
        { assetSource: 'builtin', assetId: 'lighthouse', x: 545, y: 235, scale: 1.0, rotation: 0 },
        { assetSource: 'builtin', assetId: 'ruins', x: 845, y: 245, scale: 1.15, rotation: 0 },
        { assetSource: 'builtin', assetId: 'volcano', x: 780, y: 525, scale: 1.1, rotation: 0 },
        { assetSource: 'builtin', assetId: 'ship', x: 635, y: 365, scale: 0.95, rotation: -8 },
        { assetSource: 'builtin', assetId: 'waves', x: 165, y: 530, scale: 1.1, rotation: 0 },
        { assetSource: 'builtin', assetId: 'waves', x: 1015, y: 440, scale: 1.0, rotation: 0 },
        { assetSource: 'builtin', assetId: 'compass', x: 1070, y: 590, scale: 1.25, rotation: 0 },
      ],
      labels: [
        { text: '灰盐主港', x: 465, y: 360, fontSize: 16 },
        { text: '断碑孤屿', x: 845, y: 295, fontSize: 15 },
        { text: '烬火礁岛', x: 780, y: 580, fontSize: 15 },
        { text: '迷雾分界线', x: 630, y: 120, fontSize: 13 },
      ],
    };
  }

  if (text.includes('赛博') || text.includes('城') || text.includes('区') || text.includes('环')) {
    return {
      title: '环形中枢城区蓝图',
      summary: '同心环城划分上城穹顶与外环工业带，四条主干道汇聚中心高塔。',
      hidePresetLand: true,
      strokes: [
        {
          brush: 'wash',
          shape: 'rect',
          strokeWidth: 6,
          points: [
            { x: 160, y: 105 },
            { x: 1040, y: 615 },
          ],
        },
        {
          brush: 'land',
          shape: 'circle',
          strokeWidth: 7,
          points: [
            { x: 375, y: 145 },
            { x: 825, y: 575 },
          ],
        },
        {
          brush: 'border',
          shape: 'circle',
          strokeWidth: 4,
          points: [
            { x: 485, y: 250 },
            { x: 715, y: 470 },
          ],
        },
        {
          brush: 'road',
          shape: 'line',
          strokeWidth: 4.5,
          points: [
            { x: 160, y: 360 },
            { x: 1040, y: 360 },
          ],
        },
        {
          brush: 'road',
          shape: 'line',
          strokeWidth: 4.5,
          points: [
            { x: 600, y: 105 },
            { x: 600, y: 615 },
          ],
        },
        {
          brush: 'river',
          shape: 'freehand',
          strokeWidth: 8,
          points: [
            { x: 185, y: 560 },
            { x: 350, y: 495 },
            { x: 525, y: 535 },
            { x: 775, y: 495 },
            { x: 1015, y: 550 },
          ],
        },
      ],
      stamps: [
        { assetSource: 'builtin', assetId: 'castle', x: 600, y: 355, scale: 1.35, rotation: 0 },
        { assetSource: 'builtin', assetId: 'village', x: 280, y: 240, scale: 1.1, rotation: 0 },
        { assetSource: 'builtin', assetId: 'village', x: 920, y: 240, scale: 1.1, rotation: 0 },
        { assetSource: 'builtin', assetId: 'ruins', x: 280, y: 470, scale: 1.05, rotation: 0 },
        { assetSource: 'builtin', assetId: 'lighthouse', x: 925, y: 465, scale: 1.1, rotation: 0 },
        { assetSource: 'builtin', assetId: 'compass', x: 1095, y: 605, scale: 1.15, rotation: 0 },
      ],
      labels: [
        { text: '中央白鲸高塔', x: 600, y: 408, fontSize: 16 },
        { text: '西区旧船坞', x: 280, y: 285, fontSize: 14 },
        { text: '东区霓虹雨井', x: 920, y: 285, fontSize: 14 },
        { text: '冷却运河', x: 600, y: 552, fontSize: 13 },
      ],
    };
  }

  return {
    title: '群山古都与穿城大河',
    summary: '北倚连绵雪岭，一条大河自西北奔流东南入湖，古都雄踞河湾要冲。',
    hidePresetLand: true,
    strokes: [
      {
        brush: 'land',
        shape: 'freehand',
        strokeWidth: 7,
        points: [
          { x: 120, y: 130 },
          { x: 460, y: 95 },
          { x: 890, y: 125 },
          { x: 1070, y: 270 },
          { x: 1020, y: 560 },
          { x: 620, y: 610 },
          { x: 195, y: 570 },
          { x: 105, y: 340 },
          { x: 120, y: 130 },
        ],
      },
      {
        brush: 'river',
        shape: 'freehand',
        strokeWidth: 9,
        points: [
          { x: 215, y: 145 },
          { x: 350, y: 265 },
          { x: 545, y: 335 },
          { x: 695, y: 420 },
          { x: 865, y: 485 },
        ],
      },
      {
        brush: 'lake',
        shape: 'circle',
        strokeWidth: 6,
        points: [
          { x: 805, y: 430 },
          { x: 975, y: 555 },
        ],
      },
      {
        brush: 'road',
        shape: 'freehand',
        strokeWidth: 4,
        points: [
          { x: 245, y: 470 },
          { x: 430, y: 415 },
          { x: 585, y: 320 },
          { x: 780, y: 255 },
          { x: 955, y: 270 },
        ],
      },
    ],
    stamps: [
      { assetSource: 'builtin', assetId: 'peaks', x: 310, y: 175, scale: 1.3, rotation: 0 },
      { assetSource: 'builtin', assetId: 'mountain', x: 540, y: 165, scale: 1.2, rotation: 0 },
      { assetSource: 'builtin', assetId: 'peaks', x: 760, y: 180, scale: 1.15, rotation: 0 },
      { assetSource: 'builtin', assetId: 'castle', x: 575, y: 325, scale: 1.3, rotation: 0 },
      { assetSource: 'builtin', assetId: 'pine_forest', x: 270, y: 355, scale: 1.1, rotation: 0 },
      { assetSource: 'builtin', assetId: 'grove', x: 790, y: 300, scale: 1.05, rotation: 0 },
      { assetSource: 'builtin', assetId: 'village', x: 350, y: 465, scale: 1.0, rotation: 0 },
      { assetSource: 'builtin', assetId: 'ruins', x: 925, y: 335, scale: 1.1, rotation: 0 },
      { assetSource: 'builtin', assetId: 'compass', x: 1085, y: 600, scale: 1.2, rotation: 0 },
    ],
    labels: [
      { text: '北境苍岭', x: 540, y: 215, fontSize: 15 },
      { text: '长河古都', x: 575, y: 380, fontSize: 17 },
      { text: '松烟古道', x: 350, y: 510, fontSize: 14 },
      { text: '镜月大泽', x: 890, y: 505, fontSize: 15 },
      { text: '东原遗迹', x: 925, y: 380, fontSize: 14 },
    ],
  };
}


/* ==================== AI 大纲灵感 & 正文续写 ==================== */

export async function generateAiOutlineBeats(
  config: AiProviderConfig,
  params: {
    bookTitle: string;
    existingSummary: string;
    worldContext: string;
    prompt: string;
    chapterCount: number;
    defaultVolumeName: string;
  },
): Promise<AiOutlineBeat[]> {
  const count = clamp(params.chapterCount, 2, 8);
  const systemPrompt = [
    '你是资深华语长篇小说策划编辑，擅长构建起承转合紧密、每章都有情绪推进与悬念钩子的章节细纲。',
    '请严格输出一个 JSON 对象，不要输出多余说明或 Markdown 前后缀。',
    '格式必须为：{"chapters":[{"volumeName":"卷名","title":"章节标题（不含序号）","summary":"60~120字本章核心事件与情绪推进","hook":"一句话章末钩子或伏笔提示"}]}',
  ].join('\n');

  const userPrompt = [
    `作品名：《${params.bookTitle}》`,
    `默认卷名参考：${params.defaultVolumeName}`,
    params.existingSummary.trim()
      ? `已有章节脉络：\n${params.existingSummary.trim()}`
      : '已有章节脉络：尚处开篇阶段',
    params.worldContext.trim()
      ? `核心人物与世界观设定：\n${params.worldContext.trim()}`
      : '',
    `请构思接下来的 ${count} 章剧情大纲。`,
    params.prompt.trim()
      ? `作者的剧情想法/冲突要求：${params.prompt.trim()}`
      : '作者的剧情想法：承接前文节奏，逐步抬升冲突并在末章形成阶段性高潮或反转。',
  ]
    .filter(Boolean)
    .join('\n\n');

  const raw = await callOpenAiCompatibleChat(
    config,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: 3000, action: 'AI 大纲灵感', expectJson: true },
  );

  const parsed = parseJsonFromAiOutput(
    raw,
    'AI 大纲灵感',
    '模型返回的大纲灵感未能解析为 JSON（可在「请求诊断日志」查看原文，建议重试或调整提示词）。',
  );

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { chapters?: unknown[] }).chapters)
      ? (parsed as { chapters: unknown[] }).chapters
      : [];

  const result: AiOutlineBeat[] = [];
  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
    if (!title && !summary) continue;
    result.push({
      volumeName:
        typeof obj.volumeName === 'string' && obj.volumeName.trim()
          ? obj.volumeName.trim()
          : params.defaultVolumeName,
      title: title || '未命名章节',
      summary: summary || '待补充章节细纲',
      hook:
        typeof obj.hook === 'string' && obj.hook.trim()
          ? obj.hook.trim()
          : '章末留白悬念，衔接下一章冲突。',
    });
  }

  if (result.length === 0) {
    throw new Error('模型未生成有效章节大纲，请补充剧情要求后重试。');
  }
  return result;
}

export function generateOfflineDemoOutlineBeats(params: {
  defaultVolumeName: string;
  chapterCount: number;
}): AiOutlineBeat[] {
  const pool: AiOutlineBeat[] = [
    {
      volumeName: params.defaultVolumeName,
      title: '潮汐退去后的旧信箱',
      summary:
        '主角在清晨退潮的礁石滩发现了本不该存在的旧铁信箱，里面夹着一张被盐雾浸黄的旧船票与半截密码诗。同行伙伴对来历隐瞒了关键细节，两人之间第一次出现微妙裂痕。',
      hook: '船票背面的签发日期，竟然是三天之后。',
    },
    {
      volumeName: params.defaultVolumeName,
      title: '灯塔底层的无声契约',
      summary:
        '循着船票编号夜探灯塔地下档案室，主角发现历代守灯人记录的并非航线，而是失踪者名单。一场突如其来的停电迫使主角与暗中跟踪的陌生势力正面交锋，达成脆弱的临时同盟。',
      hook: '档案柜最深处，出现了主角自己童年时的签名。',
    },
    {
      volumeName: params.defaultVolumeName,
      title: '雾钟第十三声',
      summary:
        '全镇在浓雾中响起异常的第十三声钟鸣，港口封锁、通讯中断。主角必须在潮水再次涨满前，决定是交出关键信物换取同伴脱身，还是趁乱登上那艘只在大雾里靠岸的旧船。',
      hook: '船舷灯光亮起的一瞬，甲板上站着早已宣告失踪的旧友。',
    },
    {
      volumeName: params.defaultVolumeName,
      title: '灰盐航道的逆流',
      summary:
        '登上旧船后才发现航线指向地图上被刻意抹去的空白海域。船舱内的证词与此前线索完全矛盾，主角通过核对伏笔细节拆穿了替身伪装，正式揭开幕后势力的真实图谋。',
      hook: '罗盘指针剧烈倒转，海面之下浮起成排微弱灯火。',
    },
  ];
  return pool.slice(0, clamp(params.chapterCount, 2, pool.length));
}

const LENGTH_HINT: Record<AiContinueLength, { label: string; maxTokens: number }> = {
  short: { label: '约 250~400 字（2~3 个自然段）', maxTokens: 700 },
  medium: { label: '约 500~750 字（4~6 个自然段）', maxTokens: 1200 },
  long: { label: '约 900~1200 字（6~9 个自然段）', maxTokens: 1900 },
};

export async function generateAiContinuation(
  config: AiProviderConfig,
  params: {
    bookTitle: string;
    chapterTitle: string;
    chapterSummary: string;
    recentText: string;
    worldContext: string;
    direction: AiContinueDirection;
    length: AiContinueLength;
    customInstruction: string;
  },
): Promise<string> {
  const lenCfg = LENGTH_HINT[params.length];
  const systemPrompt = [
    '你是资深华语小说代笔与润色搭档。请严格延续前文的叙事视角、文风质感、节奏与人物口吻进行无缝续写。',
    '输出要求：',
    '1. 直接输出小说正文段落，段落之间用空行分隔。',
    '2. 绝对不要输出「好的」「以下是续写」「第X段」等任何解释性前后缀。',
    '3. 严禁重复前文已经写过的最后几句，直接从断点自然往下写。',
  ].join('\n');

  const userPrompt = [
    `作品：《${params.bookTitle}》`,
    `当前章节：《${params.chapterTitle}》`,
    params.chapterSummary.trim() ? `本章微大纲：${params.chapterSummary.trim()}` : '',
    params.worldContext.trim() ? `相关设定参考：\n${params.worldContext.trim()}` : '',
    `续写方向：${params.direction}`,
    `目标篇幅：${lenCfg.label}`,
    params.customInstruction.trim()
      ? `补充剧情指令：${params.customInstruction.trim()}`
      : '',
    params.recentText.trim()
      ? `【前文末尾内容】\n${params.recentText.trim()}`
      : '【前文末尾内容】\n（当前章节尚为空白，请直接根据章节标题与微大纲写一个极具代入感的开篇）',
  ]
    .filter(Boolean)
    .join('\n\n');

  const raw = await callOpenAiCompatibleChat(
    config,
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    { maxTokens: lenCfg.maxTokens },
  );

  return raw.replace(/^```(?:\w+)?\s*|\s*```$/g, '').trim();
}

export function generateOfflineDemoContinuation(params: {
  direction: AiContinueDirection;
}): string {
  switch (params.direction) {
    case '对话冲突拉满':
      return [
        '“你早就知道那封信不是寄给我的。”他把折痕已经发白的信纸推过桌面，指节在灯光下微微泛白，“从码头上船那刻起，你就在等我自己翻开它。”',
        '对方没有立刻回答，只是慢条斯理地替自己续了半杯早已微凉的茶。窗外海雾贴着玻璃缓缓移动，把远处灯塔的光晕揉成一团模糊的橘黄。',
        '“如果我提前告诉你，”片刻后，那人终于抬眼，“你还会走到这里来吗？有些门一旦被提前画上记号，人就会本能地绕开——哪怕答案就在门后。”',
      ].join('\n\n');
    case '心理与环境细描':
      return [
        '潮声在午夜过后变得低沉，像某种隔着厚墙传来的缓慢呼吸。空气里浮动着咸涩的松木气味，混合着旧纸张受潮后特有的微酸，令人莫名生出一种时间停滞的错觉。',
        '指尖触到桌沿那道陈旧刻痕时，他忽然想起很多年前同样起雾的傍晚。那时候他还以为所有告别都会有明确的回声，直到此刻才明白，真正改变命运的瞬间，往往安静得连风声都不曾停顿。',
      ].join('\n\n');
    case '埋下悬念钩子':
      return [
        '临出门前，他下意识回头扫了一眼案头。刚才还压在铜镇纸下的半张旧海图依旧平整，可地图边缘原本空白的礁石坐标旁，不知何时多出了一行极细的新墨小字。',
        '墨迹甚至还没完全干透。屋里自始至终只有他一个人，而窗闩从内侧扣得严丝合缝。',
      ].join('\n\n');
    default:
      return [
        '走廊尽头的风铃轻响了一声，紧接着是极轻的脚步声停在门外。他不动声色地合上手中的笔记，将那枚微凉的铜钥匙滑进袖口，抬手拉开了木门。',
        '门外站着的却不是预想中的来客，而是一名拎着旧油灯的年轻信使。灯芯在穿堂风里晃了晃，映出对方递来的一只未署名的牛皮纸袋——封口处印着早已废弃十余年的旧港火漆。',
      ].join('\n\n');
  }
}
