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

function isPrivateIpOrHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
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
    const lookup = await dns.promises.lookup(hostname);
    return isPrivateIpOrHost(lookup.address);
  } catch {
    return false;
  }
}

function requestJson(
  urlStr: string,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body?: string,
  timeoutMs = 10000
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
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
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
        message: 'Chưa nhập Domain AI công khai! Hãy nhập URL HTTPS (ví dụ Cloudflare Tunnel) để máy ngoài mạng dùng được.',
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
      const res = await requestJson(`${cleanUrl}/api/tags`, 'GET', headers, undefined, 8000);
      const latencyMs = Date.now() - started;

      if (res.status < 200 || res.status >= 300) {
        return {
          reachable: false,
          externalReachable: false,
          isPrivateHost,
          latencyMs,
          models: [],
          statusLabel: 'Không ra ngoài được',
          message: res.status === 401 || res.status === 403
            ? `Server từ chối truy cập (HTTP ${res.status}) — kiểm tra lại Access Token!`
            : `Server trả về lỗi HTTP ${res.status} từ ${cleanUrl}`,
          error: `HTTP_${res.status}`,
        };
      }

      const data = JSON.parse(res.body);
      const models: string[] = Array.isArray(data?.models)
        ? data.models.map((m: any) => String(m.name || m.model || '')).filter(Boolean)
        : [];

      if (isPrivateHost) {
        return {
          reachable: true,
          externalReachable: false,
          isPrivateHost: true,
          latencyMs,
          models,
          statusLabel: 'Không ra ngoài được (Chỉ nội bộ)',
          message: `Địa chỉ ${parsed.hostname} chỉ chạy nội bộ trên máy này/LAN (${models.length} models). Máy khác ngoài Internet không truy cập được — hãy dùng Domain Cloudflare HTTPS!`,
          error: 'PRIVATE_HOST',
        };
      }

      return {
        reachable: true,
        externalReachable: true,
        isPrivateHost: false,
        latencyMs,
        models,
        statusLabel: `Ra ngoài mạng OK · ${latencyMs}ms`,
        message: `Kết nối thành công từ mạng ngoài tới ${cleanUrl} · Tìm thấy ${models.length} models.`,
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
      const payload = JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Trả lời ngắn đúng 2 từ: OK Talos' }],
        stream: false,
        options: { temperature: 0.1, num_predict: 24 },
      });

      const res = await requestJson(`${cleanUrl}/api/chat`, 'POST', headers, payload, 25000);
      const latencyMs = Date.now() - started;

      if (res.status < 200 || res.status >= 300) {
        return {
          reachable: false,
          externalReachable: false,
          latencyMs,
          message: `Test gửi AI thất bại (HTTP ${res.status}): ${res.body.slice(0, 120)}`,
          error: `HTTP_${res.status}`,
        };
      }

      const data = JSON.parse(res.body);
      const reply = String(data?.message?.content || data?.response || '').trim();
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
        message: `✓ AI trả lời OK qua ${cleanUrl} (${model}, ${latencyMs}ms): "${reply.slice(0, 80)}"`,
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

    let lastError = 'Không thể kết nối máy chủ Ollama.';
    for (const ep of endpoints) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (ep.token) headers.Authorization = `Bearer ${ep.token}`;

        const payload = JSON.stringify({
          model,
          messages: params.messages,
          stream: false,
          options: {
            temperature,
            num_predict: params.maxTokens || 2048,
          },
        });

        const res = await requestJson(`${ep.url}/api/chat`, 'POST', headers, payload, 60000);
        if (res.status >= 200 && res.status < 300) {
          const data = JSON.parse(res.body);
          const content = String(data?.message?.content || data?.response || '');
          return { content, model, endpoint: ep.url };
        }
        lastError = `HTTP ${res.status} từ ${ep.url}`;
      } catch (err: any) {
        lastError = `${ep.url}: ${err?.message || 'Lỗi kết nối'}`;
      }
    }
    throw new Error(lastError);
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

      let lastErr: Error = new Error('Không thể kết nối tới Ollama Server.');

      for (const ep of endpoints) {
        if (cancelled) return;
        try {
          const fullText = await new Promise<string>((resolve, reject) => {
            const parsed = new URL(`${ep.url}/api/chat`);
            const client = parsed.protocol === 'https:' ? https : http;
            const headers: Record<string, string> = {
              'Content-Type': 'application/json',
              'User-Agent': 'TalosOffice-AI/1.0',
            };
            if (ep.token) headers.Authorization = `Bearer ${ep.token}`;

            const payload = JSON.stringify({
              model,
              messages: params.messages,
              stream: true,
              options: {
                temperature,
                num_ctx: params.maxTokens || 4096,
              },
            });

            const req = client.request(parsed, { method: 'POST', headers }, (res) => {
              const status = res.statusCode ?? 0;
              if (status < 200 || status >= 300) {
                res.resume();
                reject(new Error(`HTTP ${status} từ ${ep.url}`));
                return;
              }

              let accumulated = '';
              let lineBuf = '';
              res.on('data', (chunk: Buffer) => {
                if (cancelled) return;
                lineBuf += chunk.toString('utf-8');
                const parts = lineBuf.split('\n');
                lineBuf = parts.pop() ?? '';
                for (const line of parts) {
                  const trimmed = line.trim();
                  if (!trimmed) continue;
                  try {
                    const obj = JSON.parse(trimmed);
                    const tok = obj?.message?.content;
                    if (tok) {
                      accumulated += tok;
                      onToken(tok);
                    }
                  } catch {}
                }
              });

              res.on('end', () => {
                if (lineBuf.trim() && !cancelled) {
                  try {
                    const obj = JSON.parse(lineBuf.trim());
                    const tok = obj?.message?.content;
                    if (tok) {
                      accumulated += tok;
                      onToken(tok);
                    }
                  } catch {}
                }
                resolve(accumulated);
              });
              res.on('error', reject);
            });

            activeReq = req;
            req.setTimeout(60000, () => req.destroy(new Error(`Timeout kết nối ${ep.url}`)));
            req.on('error', reject);
            req.write(payload);
            req.end();
          });

          if (!cancelled) onComplete(fullText);
          return;
        } catch (err: any) {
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
