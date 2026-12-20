import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { Share } from '@capacitor/share';
import type {
  AppKind,
  AppSettings,
  BankInfo,
  CloudDocumentRecord,
  LicenseStatus,
  MobileVersionInfo,
  PaymentRequest,
  PlanInfo,
  RecentDocument,
} from '../types';

export const API_BASE_URL = 'https://office-api.downloadtainguyen.com/api/v1';
export const GOOGLE_ANDROID_CLIENT_ID =
  '27218421232-hj4lvegr4u6bnpot1p9ircilepdhr564.apps.googleusercontent.com';
// Google OAuth "Web application" Client ID (same GCP project 27218421232) for Android requestIdToken().
export const GOOGLE_WEB_CLIENT_ID =
  '27218421232-bh50ojl46gafm2a9v222gfv8bj34q331.apps.googleusercontent.com';
export const APP_VERSION = '1.1.0';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  fontSize: 'medium',
  autoSave: true,
  autoSaveIntervalSec: 30,
};

export const DEFAULT_BANK: BankInfo = {
  bankCode: 'VPB',
  bankName: 'VPBank',
  accountNumber: '0869041596',
  accountName: 'TA DUC TOI',
};

export const DEFAULT_PLANS: PlanInfo[] = [
  { id: '1m', name: 'Gói 1 Tháng Cá Nhân', durationDays: 30, amountVnd: 99000, priceFormatted: '99.000 VNĐ' },
  { id: '3m', name: 'Gói 3 Tháng Tiêu Chuẩn', durationDays: 90, amountVnd: 269000, priceFormatted: '269.000 VNĐ', badge: 'PHỔ BIẾN' },
  { id: '6m', name: 'Gói 6 Tháng Bán Niên', durationDays: 180, amountVnd: 499000, priceFormatted: '499.000 VNĐ', badge: 'TIẾT KIỆM' },
  { id: '1y', name: 'Gói 1 Năm Trọn Gói VIP', durationDays: 365, amountVnd: 899000, priceFormatted: '899.000 VNĐ', badge: 'TỐI ƯU NHẤT' },
];

const KEY_ACCESS_TOKEN = 'talos_access_token';
const KEY_REFRESH_TOKEN = 'talos_refresh_token';
const KEY_USER_ID = 'talos_user_id';
const KEY_RECENT_DOCS = 'talos_recent_docs';
const KEY_REMEMBER_EMAIL = 'talos_remember_email';
const KEY_CACHED_LICENSE = 'talos_cached_license';
const KEY_SETTINGS = 'talos_settings';

const FETCH_TIMEOUT_MS = 25000;
let inFlightRefresh: Promise<boolean> | null = null;
let authEpoch = 0;
let pendingGoogleTimer: number | null = null;
let pendingGoogleReject: ((err: Error) => void) | null = null;

async function prefGet(key: string): Promise<string | null> {
  try {
    if (Capacitor.isNativePlatform()) {
      const res = await Preferences.get({ key });
      return res.value;
    }
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

async function prefSet(key: string, value: string): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Preferences.set({ key, value });
      return;
    }
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

async function prefRemove(key: string): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Preferences.remove({ key });
      return;
    }
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function unwrapData<T>(json: any): T {
  if (json && typeof json === 'object' && 'data' in json && json.success === true) {
    return json.data as T;
  }
  return json as T;
}

function extractErrorMessage(json: any, status: number): string {
  const raw =
    json?.message ??
    (typeof json?.error === 'object' && json?.error !== null ? json.error.message : json?.error);
  if (Array.isArray(raw)) {
    const joined = raw.map((x) => String(x)).filter(Boolean).join(', ');
    if (joined) return joined;
  }
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  return `HTTP ${status}`;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const PlatformBridge = {
  apiBaseUrl: API_BASE_URL,

  async getTokens() {
    const [accessToken, refreshToken, userId] = await Promise.all([
      prefGet(KEY_ACCESS_TOKEN),
      prefGet(KEY_REFRESH_TOKEN),
      prefGet(KEY_USER_ID),
    ]);
    return { accessToken, refreshToken, userId };
  },

  async saveTokens(accessToken: string, refreshToken: string, userId?: string) {
    authEpoch += 1;
    await prefSet(KEY_ACCESS_TOKEN, accessToken);
    await prefSet(KEY_REFRESH_TOKEN, refreshToken);
    if (userId) await prefSet(KEY_USER_ID, userId);
  },

  async clearTokens() {
    authEpoch += 1;
    await Promise.all([
      prefRemove(KEY_ACCESS_TOKEN),
      prefRemove(KEY_REFRESH_TOKEN),
      prefRemove(KEY_USER_ID),
      prefRemove(KEY_CACHED_LICENSE),
    ]);
  },

  async getRememberedEmail(): Promise<string> {
    return (await prefGet(KEY_REMEMBER_EMAIL)) || '';
  },

  async setRememberedEmail(email: string) {
    if (email) {
      await prefSet(KEY_REMEMBER_EMAIL, email);
    } else {
      await prefRemove(KEY_REMEMBER_EMAIL);
    }
  },

  async request<T>(
    path: string,
    opts: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; auth?: boolean; retry?: boolean } = {},
  ): Promise<T> {
    const { method = 'GET', body, auth = true, retry = true } = opts;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (auth) {
      const { accessToken } = await this.getTokens();
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    }

    const res = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401 && auth && retry) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        return this.request<T>(path, { method, body, auth, retry: false });
      }
    }

    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }

    if (!res.ok) {
      throw new ApiError(extractErrorMessage(json, res.status), res.status);
    }

    return unwrapData<T>(json);
  },

  async tryRefreshToken(): Promise<boolean> {
    if (inFlightRefresh) return inFlightRefresh;
    const startEpoch = authEpoch;
    inFlightRefresh = (async () => {
      const { userId, refreshToken } = await this.getTokens();
      if (!userId || !refreshToken) return false;
      try {
        const res = await fetchWithTimeout(
          `${API_BASE_URL}/auth/refresh`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, refreshToken }),
          },
          15000,
        );
        if (authEpoch !== startEpoch) return false;
        if (res.status === 401 || res.status === 403) {
          await this.clearTokens();
          return false;
        }
        if (!res.ok) return false;
        const data = unwrapData<{ accessToken: string; refreshToken: string }>(await res.json());
        if (authEpoch !== startEpoch) return false;
        if (data?.accessToken && data?.refreshToken) {
          await this.saveTokens(data.accessToken, data.refreshToken, userId);
          return true;
        }
        return false;
      } catch {
        // Network/timeout: keep stored tokens so offline users stay signed in
        return false;
      } finally {
        inFlightRefresh = null;
      }
    })();
    return inFlightRefresh;
  },

  auth: {
    async loginWithEmail(email: string, password: string): Promise<LicenseStatus> {
      const data = await PlatformBridge.request<{
        accessToken: string;
        refreshToken: string;
        user?: { id?: string };
      }>('/auth/login', {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), password },
        auth: false,
      });
      if (!data?.accessToken || !data?.refreshToken) {
        throw new Error('Phản hồi đăng nhập từ server không hợp lệ.');
      }
      await PlatformBridge.saveTokens(data.accessToken, data.refreshToken, data.user?.id);
      try {
        const status = await PlatformBridge.license.getStatus();
        if (status?.user?.id) await prefSet(KEY_USER_ID, status.user.id);
        return status;
      } catch (err) {
        if (!data.user?.id) await PlatformBridge.clearTokens();
        throw err;
      }
    },

    async register(email: string, password: string, displayName: string) {
      return PlatformBridge.request<{ pending: boolean; message: string }>('/auth/register', {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), password, displayName: displayName.trim() },
        auth: false,
      });
    },

    async loginWithGoogleIdToken(idToken: string): Promise<LicenseStatus> {
      const data = await PlatformBridge.request<{
        accessToken: string;
        refreshToken: string;
        licenseStatus: LicenseStatus;
      }>('/auth/google', {
        method: 'POST',
        body: { idToken },
        auth: false,
      });
      if (!data?.accessToken || !data?.refreshToken || !data?.licenseStatus?.user?.id) {
        throw new Error('Phản hồi đăng nhập Google từ server không hợp lệ.');
      }
      await PlatformBridge.saveTokens(data.accessToken, data.refreshToken, data.licenseStatus.user.id);
      await PlatformBridge.license.cacheStatus(data.licenseStatus);
      return data.licenseStatus;
    },

    async startNativeGoogleSignIn(): Promise<string> {
      return new Promise((resolve, reject) => {
        if (!window.TalosNative?.signInWithGoogle) {
          reject(
            new Error(
              'Google Sign-In native chỉ hoạt động khi chạy trên ứng dụng Android APK. Bạn có thể đăng nhập bằng Email/Mật khẩu.',
            ),
          );
          return;
        }
        if (!GOOGLE_WEB_CLIENT_ID) {
          reject(
            new Error(
              'Chưa cấu hình GOOGLE_WEB_CLIENT_ID (loại Web application trong Google Cloud Console). Vui lòng đăng nhập bằng Email/Mật khẩu.',
            ),
          );
          return;
        }

        // Cancel any previous pending Google sign-in attempt cleanly
        if (pendingGoogleTimer !== null) {
          window.clearTimeout(pendingGoogleTimer);
          pendingGoogleTimer = null;
        }
        if (pendingGoogleReject) {
          pendingGoogleReject(new Error('Đã hủy lượt đăng nhập Google trước đó.'));
          pendingGoogleReject = null;
        }

        pendingGoogleReject = reject;
        pendingGoogleTimer = window.setTimeout(() => {
          pendingGoogleTimer = null;
          pendingGoogleReject = null;
          delete window.__onTalosGoogleSignIn;
          reject(new Error('Hết thời gian chờ đăng nhập Google.'));
        }, 120000);

        window.__onTalosGoogleSignIn = (raw: string) => {
          if (pendingGoogleTimer !== null) {
            window.clearTimeout(pendingGoogleTimer);
            pendingGoogleTimer = null;
          }
          pendingGoogleReject = null;
          delete window.__onTalosGoogleSignIn;
          try {
            const parsed = JSON.parse(raw);
            if (parsed.ok && parsed.idToken) {
              resolve(parsed.idToken);
            } else {
              reject(new Error(parsed.error || 'Đã hủy đăng nhập Google.'));
            }
          } catch {
            reject(new Error('Phản hồi Google Sign-In không hợp lệ.'));
          }
        };

        try {
          window.TalosNative.signInWithGoogle(GOOGLE_WEB_CLIENT_ID);
        } catch (err: any) {
          if (pendingGoogleTimer !== null) {
            window.clearTimeout(pendingGoogleTimer);
            pendingGoogleTimer = null;
          }
          pendingGoogleReject = null;
          delete window.__onTalosGoogleSignIn;
          reject(err);
        }
      });
    },

    async forgotPassword(email: string) {
      return PlatformBridge.request<{ success: boolean; message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim().toLowerCase() },
        auth: false,
      });
    },

    async resetPassword(email: string, code: string, newPassword: string) {
      return PlatformBridge.request<{ success: boolean; message: string }>('/auth/reset-password', {
        method: 'POST',
        body: { email: email.trim().toLowerCase(), code: code.trim(), newPassword },
        auth: false,
      });
    },

    async logout() {
      try {
        const { refreshToken } = await PlatformBridge.getTokens();
        if (refreshToken) {
          await PlatformBridge.request('/auth/logout', {
            method: 'POST',
            body: { refreshToken },
          });
        }
      } catch {
        // ignore network errors on logout
      }
      try {
        window.TalosNative?.signOutGoogle?.();
      } catch {
        // ignore
      }
      await PlatformBridge.clearTokens();
    },
  },

  license: {
    async cacheStatus(status: LicenseStatus) {
      try {
        await prefSet(
          KEY_CACHED_LICENSE,
          JSON.stringify({ status, cachedAt: Date.now() }),
        );
      } catch {
        // ignore cache write errors
      }
    },

    async getCachedStatus(): Promise<{ status: LicenseStatus; cachedAt: number } | null> {
      try {
        const raw = await prefGet(KEY_CACHED_LICENSE);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { status?: LicenseStatus; cachedAt?: number };
        if (!parsed?.status?.user?.id) return null;
        return { status: parsed.status, cachedAt: Number(parsed.cachedAt || 0) };
      } catch {
        return null;
      }
    },

    async clearCachedStatus() {
      await prefRemove(KEY_CACHED_LICENSE);
    },

    evaluateOfflineLicense(cached: LicenseStatus, cachedAt?: number): { status: LicenseStatus; usable: boolean } {
      const OFFLINE_GRACE_MS = 7 * 86400000;
      const CLOCK_ROLLBACK_TOLERANCE_MS = 60000;
      const now = Date.now();
      const cacheTs = Number(cachedAt || 0);
      const invalidCacheTime =
        !cacheTs ||
        !Number.isFinite(cacheTs) ||
        cacheTs <= 0 ||
        now - cacheTs > OFFLINE_GRACE_MS ||
        now + CLOCK_ROLLBACK_TOLERANCE_MS < cacheTs;

      const expiresAt = Number(cached.user?.expiresAt || 0);
      const isExpiredNow = !cached.isAdmin && (cached.isExpired || (expiresAt > 0 && expiresAt <= now));
      const isUnlicensed = Boolean(cached.isUnlicensed || !cached.canAccessApps);
      if (invalidCacheTime || isUnlicensed || isExpiredNow) {
        const formatted = isExpiredNow
          ? 'Đã hết hạn'
          : invalidCacheTime
            ? 'Cần kết nối mạng xác thực bản quyền'
            : cached.timeRemaining;
        return {
          usable: false,
          status: {
            ...cached,
            canAccessApps: false,
            isExpired: isExpiredNow || cached.isExpired,
            requiresPurchase: true,
            timeRemaining:
              typeof formatted === 'string'
                ? { totalMs: 0, days: 0, formatted }
                : formatted,
          },
        };
      }
      return { usable: true, status: cached };
    },

    async getStatus(): Promise<LicenseStatus> {
      const status = await PlatformBridge.request<LicenseStatus>('/license/status', { method: 'GET' });
      await this.cacheStatus(status);
      return status;
    },

    async createPaymentRequest(planId: string): Promise<{ success: boolean; request: PaymentRequest }> {
      return PlatformBridge.request('/payments', { method: 'POST', body: { planId } });
    },

    async confirmPaymentSent(requestId: string): Promise<{ success: boolean; message: string; request: PaymentRequest }> {
      return PlatformBridge.request(`/payments/${encodeURIComponent(requestId)}/confirm-sent`, {
        method: 'POST',
      });
    },
  },

  ai: {
    async chat(appId: 'word' | 'excel' | 'powerpoint' | 'ai', messages: Array<{ role: string; content: string }>) {
      return PlatformBridge.request<{ model: string; reply: string }>('/ai/chat', {
        method: 'POST',
        body: { appId, messages },
      });
    },
  },

  cloud: {
    async listDocuments(): Promise<CloudDocumentRecord[]> {
      const data = await PlatformBridge.request<CloudDocumentRecord[] | { items?: CloudDocumentRecord[] }>(
        '/documents',
        { method: 'GET' },
      );
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.items)) return data.items;
      return [];
    },

    async createDocument(payload: {
      title: string;
      type: 'WORD' | 'EXCEL' | 'POWERPOINT';
      content: Record<string, any>;
    }): Promise<CloudDocumentRecord> {
      return PlatformBridge.request<CloudDocumentRecord>('/documents', {
        method: 'POST',
        body: payload,
      });
    },

    async updateDocument(
      id: string,
      payload: { title?: string; content?: Record<string, any> },
    ): Promise<CloudDocumentRecord> {
      return PlatformBridge.request<CloudDocumentRecord>(`/documents/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: payload,
      });
    },
  },

  settings: {
    async get(): Promise<AppSettings> {
      try {
        const raw = await prefGet(KEY_SETTINGS);
        if (!raw) return { ...DEFAULT_SETTINGS };
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        return {
          theme: parsed.theme === 'light' ? 'light' : 'dark',
          fontSize: parsed.fontSize === 'small' || parsed.fontSize === 'large' ? parsed.fontSize : 'medium',
          autoSave: typeof parsed.autoSave === 'boolean' ? parsed.autoSave : DEFAULT_SETTINGS.autoSave,
          autoSaveIntervalSec:
            typeof parsed.autoSaveIntervalSec === 'number' && parsed.autoSaveIntervalSec >= 5
              ? Math.min(300, Math.round(parsed.autoSaveIntervalSec))
              : DEFAULT_SETTINGS.autoSaveIntervalSec,
        };
      } catch {
        return { ...DEFAULT_SETTINGS };
      }
    },

    async save(next: AppSettings): Promise<void> {
      await prefSet(KEY_SETTINGS, JSON.stringify(next));
    },
  },

  files: {
    async clearAllDrafts(): Promise<void> {
      const existing = await this.getRecentDocs();
      for (const doc of existing) {
        try {
          if (Capacitor.isNativePlatform()) {
            await Filesystem.deleteFile({
              path: `TalosOffice/drafts/${doc.id}.json`,
              directory: Directory.Data,
            });
          } else {
            await prefRemove(`talos_draft_${doc.id}`);
          }
        } catch {
          // ignore missing files
        }
      }
      await prefSet(KEY_RECENT_DOCS, JSON.stringify([]));
    },

    async updateRecentDocMeta(id: string, patch: Partial<RecentDocument>): Promise<RecentDocument[]> {
      const existing = await this.getRecentDocs();
      const updated = existing.map((d) => (d.id === id ? { ...d, ...patch } : d));
      await prefSet(KEY_RECENT_DOCS, JSON.stringify(updated));
      return updated;
    },
    async getRecentDocs(): Promise<RecentDocument[]> {
      try {
        const raw = await prefGet(KEY_RECENT_DOCS);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    },

    async addRecentDoc(doc: Omit<RecentDocument, 'updatedAt'>): Promise<RecentDocument[]> {
      const existing = await this.getRecentDocs();
      const prev = existing.find((d) => d.id === doc.id);
      const updated: RecentDocument[] = [
        { ...prev, ...doc, updatedAt: Date.now() },
        ...existing.filter((d) => d.id !== doc.id),
      ].slice(0, 30);
      await prefSet(KEY_RECENT_DOCS, JSON.stringify(updated));
      return updated;
    },

    async removeRecentDoc(id: string): Promise<RecentDocument[]> {
      const existing = await this.getRecentDocs();
      const updated = existing.filter((d) => d.id !== id);
      await prefSet(KEY_RECENT_DOCS, JSON.stringify(updated));
      // Clean up orphaned draft file
      try {
        if (Capacitor.isNativePlatform()) {
          await Filesystem.deleteFile({
            path: `TalosOffice/drafts/${id}.json`,
            directory: Directory.Data,
          });
        } else {
          await prefRemove(`talos_draft_${id}`);
        }
      } catch {
        // ignore if draft file already gone
      }
      return updated;
    },

    async saveBinaryAndShare(fileName: string, base64Data: string, mimeType: string, share = true) {
      if (Capacitor.isNativePlatform()) {
        // Put hyphen at end so Vietnamese characters (đ, ơ, ư, Ơ, Ư...) are preserved properly
        const safeName = fileName.replace(/[^a-zA-Z0-9._\u00C0-\u024F\u1E00-\u1EFF -]/g, '_').trim() || 'TalosDocument';
        const path = `TalosOffice/${safeName}`;
        // Write to Cache directory (always writable under Android 10-15 Scoped Storage & FileProvider)
        const result = await Filesystem.writeFile({
          path,
          data: base64Data,
          directory: Directory.Cache,
          recursive: true,
        });
        if (share) {
          await Share.share({
            title: safeName,
            text: `Tệp tạo từ Talos Office: ${safeName}`,
            url: result.uri,
            dialogTitle: 'Chia sẻ / Lưu tệp',
          });
        }
        return result.uri;
      }

      // Web fallback download
      const bin = atob(base64Data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      return fileName;
    },

    async saveJsonDoc(id: string, content: string) {
      if (Capacitor.isNativePlatform()) {
        await Filesystem.writeFile({
          path: `TalosOffice/drafts/${id}.json`,
          data: content,
          directory: Directory.Data,
          encoding: Encoding.UTF8,
          recursive: true,
        });
        return;
      }
      await prefSet(`talos_draft_${id}`, content);
    },

    async loadJsonDoc(id: string): Promise<string | null> {
      try {
        if (Capacitor.isNativePlatform()) {
          const res = await Filesystem.readFile({
            path: `TalosOffice/drafts/${id}.json`,
            directory: Directory.Data,
            encoding: Encoding.UTF8,
          });
          return typeof res.data === 'string' ? res.data : null;
        }
        return await prefGet(`talos_draft_${id}`);
      } catch {
        return null;
      }
    },

    detectAppFromName(name: string): AppKind | null {
      const lower = name.toLowerCase();
      if (/\.(docx|doc|rtf|txt|md)$/.test(lower)) return 'word';
      if (/\.(xlsx|xls|csv)$/.test(lower)) return 'excel';
      if (/\.(pptx|ppt)$/.test(lower)) return 'powerpoint';
      return null;
    },
  },

  shell: {
    async checkVersion(): Promise<MobileVersionInfo> {
      return PlatformBridge.request<MobileVersionInfo>('/mobile/version', { auth: false });
    },

    async checkHealth(): Promise<boolean> {
      try {
        await PlatformBridge.request('/health', { auth: false });
        return true;
      } catch {
        return false;
      }
    },

    async checkHealthWithLatency(): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
      const start = performance.now();
      try {
        await PlatformBridge.request('/health', { auth: false });
        return { ok: true, latencyMs: Math.round(performance.now() - start) };
      } catch (err: any) {
        return {
          ok: false,
          latencyMs: Math.round(performance.now() - start),
          error: err?.message || 'Không thể kết nối server',
        };
      }
    },

    async openExternal(url: string) {
      if (Capacitor.isNativePlatform()) {
        await Browser.open({ url });
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    },
  },
};
