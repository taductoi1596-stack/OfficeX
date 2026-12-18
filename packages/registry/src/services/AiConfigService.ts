import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as http from 'http';
import * as https from 'https';
import * as dns from 'dns';
import { Collection, Document, MongoClient } from 'mongodb';

export type AiAppId = 'word' | 'excel' | 'ai' | 'powerpoint';

export interface AiSystemConfig {
  publicOllamaUrl: string;
  fallbackOllamaUrl: string;
  accessToken: string;
  models: Record<AiAppId, string>;
  temperatures: Record<AiAppId, number>;
  availableModels: string[];
  updatedAt: number;
  updatedBy?: string;
}

export interface AiPublicConfig extends Omit<AiSystemConfig, 'accessToken'> {
  accessToken: string;
  hasAccessToken: boolean;
}

export interface ExternalTestResult {
  reachable: boolean;
  externalReachable: boolean;
  isPrivateHost: boolean;
  latencyMs: number;
  models: string[];
  statusLabel: string;
  message: string;
  error?: string;
}

export interface ExternalChatTestResult {
  reachable: boolean;
  externalReachable: boolean;
  latencyMs: number;
  reply?: string;
  message: string;
  error?: string;
}

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface SystemConfigDoc extends Document {
  _id: string;
  config: AiSystemConfig;
  updatedAt: Date;
}

const DEFAULT_AI_CONFIG: AiSystemConfig = {
  publicOllamaUrl: '',
  fallbackOllamaUrl: 'http://127.0.0.1:11434',
  accessToken: '',
  models: {
    word: 'Qwen3:8b',
    excel: 'Qwen3:8b',
    ai: 'Gemma4:12b',
    powerpoint: 'qwen3.5:9b',
  },
  temperatures: {
    word: 0.2,
    excel: 0.3,
    ai: 0.7,
    powerpoint: 0.5,
  },
  availableModels: ['Qwen3:8b', 'qwen3.5:9b', 'Gemma4:12b'],
  updatedAt: 0,
};

let configCollectionPromise: Promise<Collection<SystemConfigDoc>> | undefined;
let mongoClient: MongoClient | undefined;

function getDatabaseName(uri: string): string {
  try {
    return decodeURIComponent(new URL(uri).pathname.replace(/^\/+/, '')) || 'officex_db';
  } catch {
    return 'officex_db';
  }
}

function getSystemConfigCollection(): Promise<Collection<SystemConfigDoc>> {
  if (!configCollectionPromise) {
    const uri = process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017/officex_db?replicaSet=rs0';
    mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 3500 });
    configCollectionPromise = mongoClient.connect()
      .then((client) => client.db(getDatabaseName(uri)).collection<SystemConfigDoc>('SystemConfig'))
      .catch((error) => {
        configCollectionPromise = undefined;
        mongoClient = undefined;
        throw error;
      });
  }
  return configCollectionPromise;
}

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

function isOpenAiStyleUrl(cleanUrl: string): boolean {
  return /\/v1(?:beta\/openai)?$/i.test(cleanUrl);
}

function buildOpenAiUrl(cleanUrl: string, suffix: 'models' | 'chat/completions'): string {
  return isOpenAiStyleUrl(cleanUrl) ? `${cleanUrl}/${suffix}` : `${cleanUrl}/v1/${suffix}`;
}

function extractErrorDetail(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body);
    const msg = parsed?.error?.message || parsed?.message || parsed?.error;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  } catch {}
  const stripped = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return stripped.slice(0, 140) || `HTTP ${status}`;
}

function extractChatReply(data: any): string {
  const openAiChoice = data?.choices?.[0];
  if (openAiChoice) {
    const msgContent = openAiChoice?.message?.content;
    if (typeof msgContent === 'string') return msgContent;
    if (typeof openAiChoice?.text === 'string') return openAiChoice.text;
  }
  return String(data?.message?.content || data?.response || '');
}

function extractModelIds(data: any): string[] {
  if (Array.isArray(data?.data)) {
    return data.data
      .map((m: any) => String(m?.id || m?.name || m?.model || ''))
      .filter((id: string) => Boolean(id) && !/^talos-rag:/i.test(id));
  }
  if (Array.isArray(data?.models)) {
    return data.models.map((m: any) => String(m?.name || m?.model || m?.id || '')).filter(Boolean);
  }
  return [];
}

function isPrivateIpOrHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '::1' || h === '::' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  // IPv6 address check (e.g. Cloudflare public 2606:4700:... vs private ::1 / fe80:: / fc00:: / fd00::)
  if (h.includes(':')) {
    if (h.startsWith('::ffff:')) {
      return isPrivateIpOrHost(h.slice('::ffff:'.length));
    }
    if (h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) {
      return true;
    }
    return false;
  }
  // IPv4 private ranges: 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const parts = h.split('.').map((n) => parseInt(n, 10));
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    return false;
  }
  // Hostname without dot is local machine name
  if (!h.includes('.')) return true;
  return false;
}

async function resolveIsPrivateHost(hostname: string): Promise<boolean> {
  if (isPrivateIpOrHost(hostname)) return true;
  try {
    const lookups = await dns.promises.lookup(hostname, { all: true });
    if (!Array.isArray(lookups) || lookups.length === 0) return false;
    return lookups.some((entry) => isPrivateIpOrHost(entry.address));
  } catch {
    return false;
  }
}

function requestJson(
  urlStr: string,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body?: string,
  timeoutMs = 10000,
  redirectsLeft = 3
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(urlStr);
    } catch {
      reject(new Error(`URL không hợp lệ: ${urlStr}`));
      return;
    }

    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(
      parsed,
      {
        method,
        headers: {
          'User-Agent': 'TalosOffice-AI/1.0',
          ...headers,
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (redirectsLeft > 0 && location && [301, 302, 303, 307, 308].includes(status)) {
          res.resume();
          const nextUrl = new URL(location, parsed).href;
          const nextMethod: 'GET' | 'POST' = status === 303 ? 'GET' : method;
          const nextBody = nextMethod === 'GET' ? undefined : body;
          requestJson(nextUrl, nextMethod, headers, nextBody, timeoutMs, redirectsLeft - 1)
            .then(resolve)
            .catch(reject);
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status,
            body: Buffer.concat(chunks).toString('utf-8'),
          });
        });
        res.on('error', reject);
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Hết thời gian kết nối (${Math.round(timeoutMs / 1000)}s)`));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

export class AiConfigService {
  private readonly cacheFilePath: string;

  constructor() {
    const configDir = path.join(os.homedir(), 'AppData', 'Roaming', 'OfficeX');
    try {
      if (!fs.existsSync(configDir)) fs.mkdirSync(configDir, { recursive: true });
    } catch {}
    this.cacheFilePath = path.join(configDir, 'ai_config.json');
  }

  private mergeWithDefaults(partial?: Partial<AiSystemConfig> | null): AiSystemConfig {
    return {
      publicOllamaUrl: typeof partial?.publicOllamaUrl === 'string'
        ? normalizeBaseUrl(partial.publicOllamaUrl)
        : DEFAULT_AI_CONFIG.publicOllamaUrl,
      fallbackOllamaUrl: typeof partial?.fallbackOllamaUrl === 'string'
        ? normalizeBaseUrl(partial.fallbackOllamaUrl)
        : DEFAULT_AI_CONFIG.fallbackOllamaUrl,
      accessToken: typeof partial?.accessToken === 'string' ? partial.accessToken : DEFAULT_AI_CONFIG.accessToken,
      models: {
        word: partial?.models?.word || DEFAULT_AI_CONFIG.models.word,
        excel: partial?.models?.excel || DEFAULT_AI_CONFIG.models.excel,
        ai: partial?.models?.ai || DEFAULT_AI_CONFIG.models.ai,
        powerpoint: partial?.models?.powerpoint || DEFAULT_AI_CONFIG.models.powerpoint,
      },
      temperatures: {
        word: typeof partial?.temperatures?.word === 'number' ? partial.temperatures.word : DEFAULT_AI_CONFIG.temperatures.word,
        excel: typeof partial?.temperatures?.excel === 'number' ? partial.temperatures.excel : DEFAULT_AI_CONFIG.temperatures.excel,
        ai: typeof partial?.temperatures?.ai === 'number' ? partial.temperatures.ai : DEFAULT_AI_CONFIG.temperatures.ai,
        powerpoint: typeof partial?.temperatures?.powerpoint === 'number' ? partial.temperatures.powerpoint : DEFAULT_AI_CONFIG.temperatures.powerpoint,
      },
      availableModels: Array.isArray(partial?.availableModels) && partial!.availableModels.length > 0
        ? partial!.availableModels
        : [...DEFAULT_AI_CONFIG.availableModels],
      updatedAt: typeof partial?.updatedAt === 'number' ? partial.updatedAt : Date.now(),
      updatedBy: partial?.updatedBy,
    };
  }

  private readCache(): AiSystemConfig {
    try {
      if (fs.existsSync(this.cacheFilePath)) {
        return this.mergeWithDefaults(JSON.parse(fs.readFileSync(this.cacheFilePath, 'utf-8')));
      }
    } catch {}
    return this.mergeWithDefaults();
  }

  private writeCache(config: AiSystemConfig): void {
    try {
      fs.writeFileSync(this.cacheFilePath, JSON.stringify(config, null, 2), 'utf-8');
    } catch (err) {
      console.warn('[AiConfigService] Cache write failed:', err);
    }
  }

  public async getRawConfig(): Promise<AiSystemConfig> {
    try {
      const col = await getSystemConfigCollection();
      const doc = await col.findOne({ _id: 'ai_config' });
      if (doc?.config) {
        const merged = this.mergeWithDefaults(doc.config);
        this.writeCache(merged);
        return merged;
      }
    } catch {
      // Fallback to cached local config when MongoDB is unreachable
    }
    return this.readCache();
  }

  public async getConfig(isAdmin: boolean): Promise<AiPublicConfig> {
    const raw = await this.getRawConfig();
    if (isAdmin) {
      return {
        ...raw,
        hasAccessToken: Boolean(raw.accessToken),
      };
    }
    return {
      ...raw,
      accessToken: '',
      hasAccessToken: Boolean(raw.accessToken),
    };
  }

  public async saveConfig(
    input: Partial<AiSystemConfig>,
    isAdmin: boolean,
    updatedBy?: string
  ): Promise<{ success: boolean; message: string; config?: AiPublicConfig }> {
    if (!isAdmin) {
      return { success: false, message: 'Chỉ tài khoản Admin mới có quyền chỉnh cấu hình AI!' };
    }

    const current = await this.getRawConfig();
    const merged = this.mergeWithDefaults({
      ...current,
      ...input,
      models: { ...current.models, ...(input.models || {}) },
      temperatures: { ...current.temperatures, ...(input.temperatures || {}) },
      updatedAt: Date.now(),
      updatedBy: updatedBy || current.updatedBy,
    });

    this.writeCache(merged);

    try {
      const col = await getSystemConfigCollection();
      await col.updateOne(
        { _id: 'ai_config' },
        { $set: { config: merged, updatedAt: new Date() } },
        { upsert: true }
      );
      return {
        success: true,
        message: 'Đã lưu cấu hình AI & đồng bộ lên MongoDB cho mọi máy khách!',
        config: { ...merged, hasAccessToken: Boolean(merged.accessToken) },
      };
    } catch (err: any) {
      return {
        success: true,
        message: `Đã lưu cục bộ (chưa đồng bộ MongoDB: ${err?.message || 'offline'}).`,
        config: { ...merged, hasAccessToken: Boolean(merged.accessToken) },
      };
    }
  }

  public async testExternalOllama(rawUrl: string, token = ''): Promise<ExternalTestResult> {
    const cleanUrl = normalizeBaseUrl(rawUrl);
    if (!cleanUrl) {
      return {
        reachable: false,
        externalReachable: false,
        isPrivateHost: true,
        latencyMs: 0,
        models: [],
        statusLabel: 'Không ra ngoài được',
        message: 'Chưa nhập Domain AI công khai! Hãy nhập URL HTTPS (ví dụ Cloudflare Tunnel hoặc .../v1) để máy ngoài mạng dùng được.',
        error: 'MISSING_URL',
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(cleanUrl);
    } catch {
      return {
        reachable: false,
        externalReachable: false,
        isPrivateHost: true,
        latencyMs: 0,
        models: [],
        statusLabel: 'Không ra ngoài được',
        message: `URL không hợp lệ: "${rawUrl}"`,
        error: 'INVALID_URL',
      };
    }

    const isPrivateHost = await resolveIsPrivateHost(parsed.hostname);
    const headers: Record<string, string> = {};
    if (token.trim()) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }

    const started = Date.now();
    try {
      const explicitOpenAi = isOpenAiStyleUrl(cleanUrl);
      let protocolLabel: 'OpenAI /v1' | 'Ollama' = explicitOpenAi ? 'OpenAI /v1' : 'Ollama';
      let res = await requestJson(
        explicitOpenAi ? buildOpenAiUrl(cleanUrl, 'models') : `${cleanUrl}/api/tags`,
        'GET',
        headers,
        undefined,
        8000
      );

      // Auto-fallback to OpenAI /v1/models when user enters base domain (without /v1) pointing to an OpenAI gateway
      if (!explicitOpenAi && (res.status === 404 || res.status === 405 || res.status === 500)) {
        const openAiTry = await requestJson(buildOpenAiUrl(cleanUrl, 'models'), 'GET', headers, undefined, 8000);
        if (openAiTry.status !== 404) {
          res = openAiTry;
          protocolLabel = 'OpenAI /v1';
        }
      }

      const latencyMs = Date.now() - started;

      if (res.status < 200 || res.status >= 300) {
        const detail = extractErrorDetail(res.status, res.body);
        return {
          reachable: false,
          externalReachable: false,
          isPrivateHost,
          latencyMs,
          models: [],
          statusLabel: res.status === 401 || res.status === 403 ? 'Thiếu / Sai Access Token' : 'Không ra ngoài được',
          message:
            res.status === 401 || res.status === 403
              ? `Server ${protocolLabel} yêu cầu Access Token / API Key (HTTP ${res.status}): ${detail}`
              : `Server trả về lỗi HTTP ${res.status} từ ${cleanUrl}: ${detail}`,
          error: `HTTP_${res.status}`,
        };
      }

      const data = JSON.parse(res.body);
      const models = extractModelIds(data);

      if (isPrivateHost) {
        return {
          reachable: true,
          externalReachable: false,
          isPrivateHost: true,
          latencyMs,
          models,
          statusLabel: 'Không ra ngoài được (Chỉ nội bộ)',
          message: `Địa chỉ ${parsed.hostname} chỉ chạy nội bộ trên máy này/LAN (${models.length} models). Máy khác ngoài Internet không truy cập được — hãy dùng Domain HTTPS công khai!`,
          error: 'PRIVATE_HOST',
        };
      }

      return {
        reachable: true,
        externalReachable: true,
        isPrivateHost: false,
        latencyMs,
        models,
        statusLabel: `Ra ngoài mạng OK (${protocolLabel}) · ${latencyMs}ms`,
        message: `Kết nối thành công chuẩn ${protocolLabel} từ mạng ngoài tới ${cleanUrl} · Tìm thấy ${models.length} models.`,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - started;
      return {
        reachable: false,
        externalReachable: false,
        isPrivateHost,
        latencyMs,
        models: [],
        statusLabel: 'Không ra ngoài được',
        message: `Không kết nối được tới ${cleanUrl}: ${err?.message || 'Lỗi mạng'}`,
        error: err?.message || 'NETWORK_ERROR',
      };
    }
  }

  public async testExternalChat(rawUrl: string, token = '', model = 'Qwen3:8b'): Promise<ExternalChatTestResult> {
    const cleanUrl = normalizeBaseUrl(rawUrl);
    if (!cleanUrl) {
      return {
        reachable: false,
        externalReachable: false,
        latencyMs: 0,
        message: 'Chưa có URL Domain AI để test.',
        error: 'MISSING_URL',
      };
    }

    let parsed: URL;
    try {
      parsed = new URL(cleanUrl);
    } catch {
      return {
        reachable: false,
        externalReachable: false,
        latencyMs: 0,
        message: `URL không hợp lệ: "${rawUrl}"`,
        error: 'INVALID_URL',
      };
    }

    const isPrivateHost = await resolveIsPrivateHost(parsed.hostname);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token.trim()) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }

    const started = Date.now();
    try {
      const messages = [{ role: 'user', content: 'Trả lời ngắn đúng 2 từ: OK Talos' }];
      const explicitOpenAi = isOpenAiStyleUrl(cleanUrl);

      const callChat = (useOpenAi: boolean) => {
        const targetUrl = useOpenAi ? buildOpenAiUrl(cleanUrl, 'chat/completions') : `${cleanUrl}/api/chat`;
        const payload = useOpenAi
          ? JSON.stringify({ model, messages, stream: false, temperature: 0.1, max_tokens: 24 })
          : JSON.stringify({ model, messages, stream: false, options: { temperature: 0.1, num_predict: 24 } });
        return requestJson(targetUrl, 'POST', headers, payload, 25000);
      };

      let protocolLabel: 'OpenAI /v1' | 'Ollama' = explicitOpenAi ? 'OpenAI /v1' : 'Ollama';
      let res = await callChat(explicitOpenAi);
      if (!explicitOpenAi && (res.status === 404 || res.status === 405 || res.status === 500)) {
        const openAiTry = await callChat(true);
        if (openAiTry.status !== 404) {
          res = openAiTry;
          protocolLabel = 'OpenAI /v1';
        }
      }

      const latencyMs = Date.now() - started;

      if (res.status < 200 || res.status >= 300) {
        const detail = extractErrorDetail(res.status, res.body);
        return {
          reachable: false,
          externalReachable: false,
          latencyMs,
          message:
            res.status === 401 || res.status === 403
              ? `Thiếu hoặc sai Access Token (${protocolLabel}, HTTP ${res.status}): ${detail}`
              : `Test gửi AI thất bại (HTTP ${res.status}): ${detail}`,
          error: `HTTP_${res.status}`,
        };
      }

      const data = JSON.parse(res.body);
      const reply = extractChatReply(data).trim();
      if (isPrivateHost) {
        return {
          reachable: true,
          externalReachable: false,
          latencyMs,
          reply,
          message: `Model "${model}" chạy OK trên nội bộ (${latencyMs}ms), nhưng ${parsed.hostname} KHÔNG ra được ngoài mạng!`,
          error: 'PRIVATE_HOST',
        };
      }

      return {
        reachable: true,
        externalReachable: true,
        latencyMs,
        reply,
        message: `✓ AI trả lời OK chuẩn ${protocolLabel} qua ${cleanUrl} (${model}, ${latencyMs}ms): "${reply.slice(0, 80)}"`,
      };
    } catch (err: any) {
      return {
        reachable: false,
        externalReachable: false,
        latencyMs: Date.now() - started,
        message: `Không gửi được prompt tới ${cleanUrl}: ${err?.message || 'Lỗi mạng'}`,
        error: err?.message || 'NETWORK_ERROR',
      };
    }
  }

  private async getCandidateEndpoints(): Promise<{ url: string; token: string }[]> {
    const cfg = await this.getRawConfig();
    const list: { url: string; token: string }[] = [];
    if (cfg.publicOllamaUrl) {
      list.push({ url: cfg.publicOllamaUrl, token: cfg.accessToken });
    }
    if (cfg.fallbackOllamaUrl && cfg.fallbackOllamaUrl !== cfg.publicOllamaUrl) {
      list.push({ url: cfg.fallbackOllamaUrl, token: '' });
    }
    if (list.length === 0) {
      list.push({ url: 'http://127.0.0.1:11434', token: '' });
    }
    return list;
  }

  public async chat(params: {
    appId: AiAppId;
    messages: AiChatMessage[];
    model?: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<{ content: string; model: string; endpoint: string }> {
    const cfg = await this.getRawConfig();
    const model = params.model || cfg.models[params.appId] || 'Qwen3:8b';
    const temperature = params.temperature ?? cfg.temperatures[params.appId] ?? 0.5;
    const endpoints = await this.getCandidateEndpoints();

    let lastError = 'Không thể kết nối máy chủ AI.';
    for (const ep of endpoints) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (ep.token) headers.Authorization = `Bearer ${ep.token}`;

        const explicitOpenAi = isOpenAiStyleUrl(ep.url);
        const invokeEndpoint = (useOpenAi: boolean) => {
          const targetUrl = useOpenAi ? buildOpenAiUrl(ep.url, 'chat/completions') : `${ep.url}/api/chat`;
          const payload = useOpenAi
            ? JSON.stringify({
                model,
                messages: params.messages,
                stream: false,
                temperature,
                max_tokens: params.maxTokens || 2048,
              })
            : JSON.stringify({
                model,
                messages: params.messages,
                stream: false,
                options: {
                  temperature,
                  num_predict: params.maxTokens || 2048,
                },
              });
          return requestJson(targetUrl, 'POST', headers, payload, 60000);
        };

        let res = await invokeEndpoint(explicitOpenAi);
        if (!explicitOpenAi && (res.status === 404 || res.status === 405 || res.status === 500)) {
          const openAiTry = await invokeEndpoint(true);
          if (openAiTry.status !== 404) res = openAiTry;
        }

        if (res.status >= 200 && res.status < 300) {
          const data = JSON.parse(res.body);
          const content = extractChatReply(data);
          return { content, model, endpoint: ep.url };
        }
        lastError = `HTTP ${res.status} từ ${ep.url}: ${extractErrorDetail(res.status, res.body)}`;
      } catch (err: any) {
        lastError = `${ep.url}: ${err?.message || 'Lỗi kết nối'}`;
      }
    }
    throw new Error(lastError);
  }

  private streamSingleEndpoint(
    targetUrl: string,
    useOpenAi: boolean,
    token: string,
    model: string,
    messages: AiChatMessage[],
    temperature: number,
    maxTokens: number | undefined,
    onToken: (token: string) => void,
    isCancelled: () => boolean,
    setActiveReq: (req: http.ClientRequest | null) => void,
    redirectsLeft = 3
  ): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const parsed = new URL(targetUrl);
      const client = parsed.protocol === 'https:' ? https : http;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'TalosOffice-AI/1.0',
      };
      if (token) headers.Authorization = `Bearer ${token}`;

      const payload = useOpenAi
        ? JSON.stringify({
            model,
            messages,
            stream: true,
            temperature,
            max_tokens: maxTokens || 4096,
          })
        : JSON.stringify({
            model,
            messages,
            stream: true,
            options: {
              temperature,
              num_ctx: maxTokens || 4096,
            },
          });

      const req = client.request(parsed, { method: 'POST', headers }, (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (redirectsLeft > 0 && location && [301, 302, 307, 308].includes(status)) {
          res.resume();
          const nextUrl = new URL(location, parsed).href;
          this.streamSingleEndpoint(
            nextUrl, useOpenAi, token, model, messages, temperature, maxTokens,
            onToken, isCancelled, setActiveReq, redirectsLeft - 1
          ).then(resolve).catch(reject);
          return;
        }
        if (status < 200 || status >= 300) {
          const errChunks: Buffer[] = [];
          res.on('data', (c: Buffer) => errChunks.push(c));
          res.on('end', () => {
            const errBody = Buffer.concat(errChunks).toString('utf-8');
            const err: any = new Error(`HTTP ${status}: ${extractErrorDetail(status, errBody)}`);
            err.status = status;
            reject(err);
          });
          res.on('error', reject);
          return;
        }

        let accumulated = '';
        let lineBuf = '';
        const processLine = (rawLine: string) => {
          const trimmed = rawLine.trim();
          if (!trimmed) return;
          const jsonStr = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed;
          if (!jsonStr || jsonStr === '[DONE]') return;
          try {
            const obj = JSON.parse(jsonStr);
            const tok =
              obj?.choices?.[0]?.delta?.content ??
              obj?.choices?.[0]?.message?.content ??
              obj?.message?.content ??
              obj?.response;
            if (typeof tok === 'string' && tok.length > 0) {
              accumulated += tok;
              onToken(tok);
            }
          } catch {}
        };

        res.on('data', (chunk: Buffer) => {
          if (isCancelled()) return;
          lineBuf += chunk.toString('utf-8');
          const parts = lineBuf.split('\n');
          lineBuf = parts.pop() ?? '';
          for (const line of parts) processLine(line);
        });

        res.on('end', () => {
          if (lineBuf.trim() && !isCancelled()) processLine(lineBuf);
          resolve(accumulated);
        });
        res.on('error', reject);
      });

      setActiveReq(req);
      req.setTimeout(60000, () => req.destroy(new Error(`Timeout kết nối ${targetUrl}`)));
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  }

  public streamChat(
    params: {
      appId: AiAppId;
      messages: AiChatMessage[];
      model?: string;
      temperature?: number;
      maxTokens?: number;
    },
    onToken: (token: string) => void,
    onComplete: (fullText: string) => void,
    onError: (err: Error) => void
  ): () => void {
    let cancelled = false;
    let activeReq: http.ClientRequest | null = null;

    const run = async () => {
      const cfg = await this.getRawConfig();
      const model = params.model || cfg.models[params.appId] || 'Qwen3:8b';
      const temperature = params.temperature ?? cfg.temperatures[params.appId] ?? 0.5;
      const endpoints = await this.getCandidateEndpoints();

      let lastErr: Error = new Error('Không thể kết nối tới AI Server.');

      for (const ep of endpoints) {
        if (cancelled) return;
        const explicitOpenAi = isOpenAiStyleUrl(ep.url);
        try {
          const fullText = await this.streamSingleEndpoint(
            explicitOpenAi ? buildOpenAiUrl(ep.url, 'chat/completions') : `${ep.url}/api/chat`,
            explicitOpenAi,
            ep.token,
            model,
            params.messages,
            temperature,
            params.maxTokens,
            onToken,
            () => cancelled,
            (r) => { activeReq = r; }
          );

          if (!cancelled) onComplete(fullText);
          return;
        } catch (err: any) {
          const status = err?.status;
          if (!explicitOpenAi && (status === 404 || status === 405 || status === 500) && !cancelled) {
            try {
              const fullText = await this.streamSingleEndpoint(
                buildOpenAiUrl(ep.url, 'chat/completions'),
                true,
                ep.token,
                model,
                params.messages,
                temperature,
                params.maxTokens,
                onToken,
                () => cancelled,
                (r) => { activeReq = r; }
              );
              if (!cancelled) onComplete(fullText);
              return;
            } catch (openAiErr: any) {
              lastErr = openAiErr instanceof Error ? openAiErr : new Error(String(openAiErr));
              continue;
            }
          }
          lastErr = err instanceof Error ? err : new Error(String(err));
        }
      }

      if (!cancelled) onError(lastErr);
    };

    void run();

    return () => {
      cancelled = true;
      try { activeReq?.destroy(); } catch {}
    };
  }
}
