import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as https from 'https';
import * as http from 'http';
import * as crypto from 'crypto';
import { URL } from 'url';
import { WindowsAppInstallerService, WORKPLACE_APPS } from './WindowsAppInstallerService';
import {
  SUBSCRIPTION_PLANS,
  LicenseStatusResult,
  PaymentRequestRecord,
  UserAccount,
  UserAccountStatus,
} from './LicenseService';
import { GoogleOAuthConfig, GoogleUserProfile } from './GoogleOAuthService';

export const DEFAULT_TALOS_API_URL = 'https://office-api.downloadtainguyen.com/api/v1';

interface RemoteSessionData {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  cachedStatus?: LicenseStatusResult;
  updatedAt: number;
}

const MAX_DATE_MS = 8640000000000000;
const REQUEST_TIMEOUT_MS = 20000;

function getApiBaseUrl(): string {
  const raw = String(process.env.TALOS_API_URL || DEFAULT_TALOS_API_URL).trim();
  return raw.replace(/\/+$/, '');
}

function getDeviceInfo() {
  const hostname = os.hostname();
  let primaryIp = '127.0.0.1';
  try {
    const nets = os.networkInterfaces();
    for (const key of Object.keys(nets)) {
      for (const net of nets[key] || []) {
        if (!net.internal && net.family === 'IPv4' && net.address) {
          primaryIp = net.address;
          break;
        }
      }
      if (primaryIp !== '127.0.0.1') break;
    }
  } catch {}
  const deviceId = crypto
    .createHash('sha256')
    .update(`${hostname}|${os.platform()}|${os.arch()}|${os.userInfo().username}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
  return { hostname, primaryIp, deviceId, isTrialClaimedOnDevice: false };
}

function unwrapData<T = any>(payload: any): T {
  if (payload && typeof payload === 'object' && 'data' in payload && 'success' in payload) {
    return payload.data as T;
  }
  return payload as T;
}

function extractApiErrorMessage(parsed: any, statusCode: number): string {
  if (typeof parsed?.message === 'string' && parsed.message.trim()) return parsed.message.trim();
  if (Array.isArray(parsed?.message) && parsed.message.length > 0) return String(parsed.message[0]);
  if (typeof parsed?.error?.message === 'string' && parsed.error.message.trim()) return parsed.error.message.trim();
  if (typeof parsed?.error === 'string' && parsed.error.trim()) return parsed.error.trim();
  return `Lỗi máy chủ (HTTP ${statusCode})`;
}

export class RemoteApiLicenseService {
  private readonly workspaceRoot: string;
  private readonly sessionPath: string;
  private sessionCache: RemoteSessionData | null | undefined = undefined;
  private inFlightRefresh: Promise<boolean> | null = null;
  private sessionEpoch = 0;

  constructor(workspaceRoot?: string) {
    this.workspaceRoot = workspaceRoot || process.cwd();
    const dir = path.join(os.homedir(), '.officex');
    if (!fs.existsSync(dir)) {
      try { fs.mkdirSync(dir, { recursive: true }); } catch {}
    }
    this.sessionPath = path.join(dir, 'remote_session.json');
  }

  private readSession(): RemoteSessionData | null {
    if (this.sessionCache !== undefined) return this.sessionCache;
    try {
      if (!fs.existsSync(this.sessionPath)) {
        this.sessionCache = null;
        return null;
      }
      const parsed = JSON.parse(fs.readFileSync(this.sessionPath, 'utf-8'));
      if (parsed?.accessToken && parsed?.refreshToken && parsed?.userId) {
        this.sessionCache = parsed as RemoteSessionData;
        return this.sessionCache;
      }
    } catch {}
    this.sessionCache = null;
    return null;
  }

  private writeSession(data: RemoteSessionData | null): void {
    this.sessionCache = data;
    try {
      if (!data) {
        if (fs.existsSync(this.sessionPath)) fs.unlinkSync(this.sessionPath);
        return;
      }
      const dir = path.dirname(this.sessionPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.sessionPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf-8', mode: 0o600 });
      fs.renameSync(tmp, this.sessionPath);
    } catch (err: any) {
      console.warn('[RemoteLicense] Failed writing session:', err?.message || err);
    }
  }

  private async getInstalledAppsCount(): Promise<number> {
    try {
      const installer = new WindowsAppInstallerService(this.workspaceRoot);
      const st = await installer.getAllAppsStatus();
      return Object.keys(WORKPLACE_APPS).filter((id) => st[id]?.isInstalled || st[id]?.inControlPanel).length;
    } catch {
      return 0;
    }
  }

  private async makeLoggedOutStatus(): Promise<LicenseStatusResult> {
    return {
      isLoggedIn: false,
      user: null,
      isAdmin: false,
      isPendingApproval: false,
      isUnlicensed: false,
      requiresPurchase: true,
      canAccessApps: false,
      isExpired: true,
      isTrial: false,
      timeRemaining: {
        totalMs: 0,
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0,
        formatted: 'Chưa đăng nhập',
      },
      deviceInfo: getDeviceInfo(),
      installedAppsCount: await this.getInstalledAppsCount(),
    };
  }

  private async normalizeStatus(raw: any): Promise<LicenseStatusResult> {
    if (!raw || !raw.isLoggedIn || !raw.user) {
      return await this.makeLoggedOutStatus();
    }
    const u = raw.user;
    const isAdmin = Boolean(raw.isAdmin || String(u.role || '').toLowerCase() === 'admin' || String(u.role || '').toUpperCase() === 'SUPER_ADMIN');
    const statusStr = String(u.status || u.licenseStatus || (isAdmin ? 'approved' : 'unlicensed')).toLowerCase() as UserAccountStatus;
    const expMs = typeof u.expiresAt === 'number' && Number.isFinite(u.expiresAt)
      ? u.expiresAt
      : (u.expiresAt ? new Date(u.expiresAt).getTime() : (isAdmin ? MAX_DATE_MS : 0));
    const remMs = typeof raw.timeRemaining?.totalMs === 'number'
      ? raw.timeRemaining.totalMs
      : (isAdmin ? MAX_DATE_MS : Math.max(0, expMs - Date.now()));
    const days = typeof raw.timeRemaining?.days === 'number' ? raw.timeRemaining.days : (isAdmin ? 0 : Math.floor(remMs / 86400000));
    const hours = typeof raw.timeRemaining?.hours === 'number' ? raw.timeRemaining.hours : (isAdmin ? 0 : Math.floor((remMs % 86400000) / 3600000));
    const minutes = typeof raw.timeRemaining?.minutes === 'number' ? raw.timeRemaining.minutes : (isAdmin ? 0 : Math.floor((remMs % 3600000) / 60000));
    const seconds = typeof raw.timeRemaining?.seconds === 'number' ? raw.timeRemaining.seconds : (isAdmin ? 0 : Math.floor((remMs % 60000) / 1000));
    const planId = String(u.planId || (isAdmin ? '1y' : 'none'));
    const planName = u.planName || SUBSCRIPTION_PLANS[planId]?.name || (isAdmin ? 'Gói VIP Quản trị viên' : 'Chưa mua bản quyền');
    const regMs = typeof u.registeredAt === 'number' ? u.registeredAt : (u.createdAt ? new Date(u.createdAt).getTime() : Date.now());
    const canAccessApps = Boolean(raw.canAccessApps);

    return {
      isLoggedIn: true,
      isAdmin,
      isPendingApproval: Boolean(raw.isPendingApproval || (!isAdmin && statusStr === 'pending')),
      isUnlicensed: Boolean(raw.isUnlicensed || (!isAdmin && statusStr === 'unlicensed')),
      requiresPurchase: raw.requiresPurchase !== undefined ? Boolean(raw.requiresPurchase) : !canAccessApps,
      canAccessApps,
      isExpired: Boolean(raw.isExpired),
      isTrial: Boolean(raw.isTrial || (!isAdmin && planId === 'trial_3d')),
      user: {
        id: String(u.id || ''),
        email: String(u.email || ''),
        fullName: String(u.fullName || u.displayName || u.email || ''),
        role: isAdmin ? 'admin' : 'user',
        status: statusStr,
        planId,
        planName,
        registeredAt: regMs,
        registeredAtFormatted: u.registeredAtFormatted || new Date(regMs).toLocaleDateString('vi-VN'),
        approvedAt: u.approvedAt ? Number(u.approvedAt) : undefined,
        expiresAt: expMs,
        expiresAtFormatted: u.expiresAtFormatted || (isAdmin ? 'Vô Hạn (Admin VIP)' : expMs > 0 ? new Date(expMs).toLocaleDateString('vi-VN') : 'Chưa kích hoạt'),
        licenseKey: String(u.licenseKey || ''),
        issuedBy: String(u.issuedBy || 'Talos Office Cloud'),
        authProvider: u.authProvider === 'google' ? 'google' : 'local',
        avatarUrl: u.avatarUrl || undefined,
      },
      timeRemaining: {
        totalMs: remMs,
        days,
        hours,
        minutes,
        seconds,
        formatted: raw.timeRemaining?.formatted || (isAdmin ? 'Vô hạn (Admin VIP)' : canAccessApps ? `${days} ngày còn lại` : 'Chưa có bản quyền'),
      },
      deviceInfo: getDeviceInfo(),
      installedAppsCount: await this.getInstalledAppsCount(),
    };
  }

  private rawRequest(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    apiPath: string,
    opts?: { body?: any; token?: string; timeoutMs?: number },
  ): Promise<{ status: number; data: any }> {
    return new Promise((resolve, reject) => {
      const base = getApiBaseUrl();
      const targetUrl = `${base}${apiPath.startsWith('/') ? apiPath : `/${apiPath}`}`;
      let u: URL;
      try {
        u = new URL(targetUrl);
      } catch {
        reject(new Error(`URL API không hợp lệ: ${targetUrl}`));
        return;
      }
      const lib = u.protocol === 'https:' ? https : http;
      const bodyStr = opts?.body !== undefined ? JSON.stringify(opts.body) : undefined;
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Talos-Client': 'desktop',
      };
      if (bodyStr !== undefined) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = String(Buffer.byteLength(bodyStr, 'utf-8'));
      }
      if (opts?.token) {
        headers.Authorization = `Bearer ${opts.token}`;
      }

      const req = lib.request(
        {
          hostname: u.hostname,
          port: u.port || (u.protocol === 'https:' ? 443 : 80),
          path: `${u.pathname}${u.search}`,
          method,
          headers,
          timeout: opts?.timeoutMs || REQUEST_TIMEOUT_MS,
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf-8');
          res.on('data', (c) => { raw += c; });
          res.on('end', () => {
            let parsed: any = null;
            try {
              parsed = raw ? JSON.parse(raw) : {};
            } catch {
              parsed = { message: raw.slice(0, 200) };
            }
            resolve({ status: res.statusCode || 500, data: parsed });
          });
        },
      );
      req.on('timeout', () => req.destroy(new Error('Kết nối máy chủ bản quyền quá thời gian chờ.')));
      req.on('error', (err: any) => {
        reject(new Error(`Không kết nối được máy chủ Talos Office (${u.host}): ${err?.message || err}`));
      });
      if (bodyStr !== undefined) req.write(bodyStr);
      req.end();
    });
  }

  private async refreshAccessToken(): Promise<boolean> {
    if (this.inFlightRefresh) return this.inFlightRefresh;
    const myEpoch = this.sessionEpoch;
    const session = this.readSession();
    if (!session?.refreshToken || !session?.userId) return false;

    this.inFlightRefresh = (async () => {
      try {
        const res = await this.rawRequest('POST', '/auth/refresh', {
          body: { userId: session.userId, refreshToken: session.refreshToken },
          timeoutMs: 12000,
        });
        if (myEpoch !== this.sessionEpoch) return false;
        if (res.status >= 200 && res.status < 300) {
          const d = unwrapData<any>(res.data);
          if (d?.accessToken && d?.refreshToken) {
            this.writeSession({
              ...session,
              accessToken: d.accessToken,
              refreshToken: d.refreshToken,
              updatedAt: Date.now(),
            });
            return true;
          }
        }
        if (res.status === 401 || res.status === 403) {
          this.writeSession(null);
        }
        return false;
      } catch {
        return false;
      } finally {
        this.inFlightRefresh = null;
      }
    })();
    return this.inFlightRefresh;
  }

  private async request<T = any>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    apiPath: string,
    opts?: { body?: any; auth?: boolean; timeoutMs?: number },
  ): Promise<T> {
    const needAuth = opts?.auth !== false;
    const session = needAuth ? this.readSession() : null;
    if (needAuth && !session?.accessToken) {
      throw Object.assign(new Error('Vui lòng đăng nhập tài khoản.'), { statusCode: 401 });
    }

    let res = await this.rawRequest(method, apiPath, {
      body: opts?.body,
      token: needAuth ? session?.accessToken : undefined,
      timeoutMs: opts?.timeoutMs,
    });

    if (needAuth && res.status === 401) {
      const refreshed = await this.refreshAccessToken();
      if (refreshed) {
        const latest = this.readSession();
        res = await this.rawRequest(method, apiPath, {
          body: opts?.body,
          token: latest?.accessToken,
          timeoutMs: opts?.timeoutMs,
        });
      }
    }

    if (res.status >= 400) {
      throw Object.assign(new Error(extractApiErrorMessage(res.data, res.status)), {
        statusCode: res.status,
      });
    }
    return unwrapData<T>(res.data);
  }

  public async getStatus(): Promise<LicenseStatusResult> {
    const session = this.readSession();
    if (!session?.accessToken) {
      return await this.makeLoggedOutStatus();
    }
    try {
      const raw = await this.request<any>('GET', '/license/status', { auth: true, timeoutMs: 12000 });
      const normalized = await this.normalizeStatus(raw);
      const current = this.readSession();
      if (current) {
        this.writeSession({ ...current, cachedStatus: normalized, updatedAt: Date.now() });
      }
      return normalized;
    } catch (err: any) {
      if (err?.statusCode === 401) {
        this.writeSession(null);
        return await this.makeLoggedOutStatus();
      }
      // Transient offline / 502 fallback: preserve last verified cache (never grant access if never licensed)
      if (session.cachedStatus) {
        return { ...session.cachedStatus, deviceInfo: getDeviceInfo(), installedAppsCount: await this.getInstalledAppsCount() };
      }
      return await this.makeLoggedOutStatus();
    }
  }

  public async register(payload: {
    email: string;
    password: string;
    fullName: string;
    planId?: string;
  }): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.request<any>('POST', '/auth/register', {
        auth: false,
        body: {
          email: String(payload?.email || '').trim().toLowerCase(),
          password: String(payload?.password || ''),
          displayName: String(payload?.fullName || '').trim() || String(payload?.email || '').split('@')[0],
        },
      });
      return {
        success: true,
        message: res?.message || 'Đăng ký thành công! Tài khoản đang chờ Quản trị viên phê duyệt.',
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Đăng ký thất bại.' };
    }
  }

  public async login(email: string, password: string): Promise<{ success: boolean; message: string }> {
    try {
      this.sessionEpoch++;
      const res = await this.request<any>('POST', '/auth/login', {
        auth: false,
        body: {
          email: String(email || '').trim().toLowerCase(),
          password: String(password || ''),
        },
      });
      if (!res?.accessToken || !res?.refreshToken || !res?.user?.id) {
        return { success: false, message: 'Phản hồi đăng nhập không hợp lệ từ máy chủ.' };
      }
      this.writeSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        userId: res.user.id,
        email: res.user.email,
        updatedAt: Date.now(),
      });
      await this.getStatus();
      return { success: true, message: `Chào mừng ${res.user.displayName || res.user.email}!` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Email hoặc mật khẩu không đúng.' };
    }
  }

  public async resolveGoogleOAuthConfig(): Promise<GoogleOAuthConfig | null> {
    try {
      const res = await this.request<{ configured: boolean; clientId: string | null }>(
        'GET',
        '/auth/google/desktop-config',
        { auth: false, timeoutMs: 10000 },
      );
      if (res?.configured && res?.clientId) {
        return { clientId: res.clientId };
      }
    } catch {}
    const envId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
    return envId ? { clientId: envId } : null;
  }

  public async loginWithGoogleCode(payload: {
    code: string;
    redirectUri: string;
    codeVerifier: string;
  }): Promise<{ success: boolean; message: string }> {
    try {
      this.sessionEpoch++;
      const res = await this.request<any>('POST', '/auth/google/exchange', {
        auth: false,
        body: payload,
      });
      if (!res?.accessToken || !res?.refreshToken || !res?.user?.id) {
        return { success: false, message: 'Không nhận được phiên đăng nhập từ máy chủ.' };
      }
      const normalized = res.licenseStatus ? await this.normalizeStatus(res.licenseStatus) : undefined;
      this.writeSession({
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
        userId: res.user.id,
        email: res.user.email,
        cachedStatus: normalized,
        updatedAt: Date.now(),
      });
      return {
        success: true,
        message: normalized?.canAccessApps
          ? `Đăng nhập Google thành công (${res.user.email}).`
          : `Đăng nhập Google thành công! Chọn gói bản quyền để mở khóa Word, Excel, PowerPoint & AI.`,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Đăng nhập Google thất bại.' };
    }
  }

  public async loginWithGoogle(_profile: GoogleUserProfile): Promise<{ success: boolean; message: string }> {
    return {
      success: false,
      message: 'Vui lòng dùng đăng nhập Google qua máy chủ API (loginWithGoogleCode).',
    };
  }

  public async createPaymentRequest(
    planId: '1m' | '3m' | '6m' | '1y',
  ): Promise<{ success: boolean; message: string; request?: PaymentRequestRecord }> {
    try {
      const res = await this.request<any>('POST', '/payments', {
        auth: true,
        body: { planId },
      });
      const rec = res?.request as PaymentRequestRecord | undefined;
      if (!rec) {
        return { success: false, message: 'Không tạo được mã QR thanh toán.' };
      }
      return {
        success: true,
        message: `Đã tạo mã thanh toán ${rec.id}. Vui lòng quét mã QR VPBank và bấm "Tôi đã thanh toán".`,
        request: rec,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Không thể tạo đơn thanh toán.' };
    }
  }

  public async confirmPaymentSent(
    requestId: string,
  ): Promise<{ success: boolean; message: string; request?: PaymentRequestRecord }> {
    try {
      const res = await this.request<any>(
        'POST',
        `/payments/${encodeURIComponent(String(requestId || '').trim())}/confirm-sent`,
        {
          auth: true,
          body: { source: 'desktop' },
        },
      );
      return {
        success: Boolean(res?.success !== false),
        message: res?.message || 'Đã gửi yêu cầu xác nhận thanh toán tới Quản trị viên.',
        request: res?.request,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Không thể gửi xác nhận thanh toán.' };
    }
  }

  public async getPaymentRequests(): Promise<PaymentRequestRecord[]> {
    try {
      const list = await this.request<PaymentRequestRecord[]>('GET', '/admin/payments', { auth: true });
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  public async approvePaymentRequest(requestId: string): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.request<any>(
        'POST',
        `/admin/payments/${encodeURIComponent(String(requestId || '').trim())}/approve`,
        { auth: true },
      );
      return { success: true, message: res?.message || 'Đã duyệt thanh toán.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Duyệt đơn thanh toán thất bại.' };
    }
  }

  public async rejectPaymentRequest(requestId: string): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.request<any>(
        'POST',
        `/admin/payments/${encodeURIComponent(String(requestId || '').trim())}/reject`,
        { auth: true },
      );
      return { success: true, message: res?.message || 'Đã từ chối đơn thanh toán.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Từ chối đơn thanh toán thất bại.' };
    }
  }

  public async upgradePlan(planId: UserAccount['planId']): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.request<any>('POST', '/license/upgrade', {
        auth: true,
        body: { planId },
      });
      await this.getStatus();
      return { success: true, message: res?.message || 'Gia hạn thành công.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gia hạn thất bại.' };
    }
  }

  public async logout(): Promise<{ success: boolean; message: string }> {
    this.sessionEpoch++;
    const session = this.readSession();
    if (session?.refreshToken && session?.accessToken) {
      await this.rawRequest('POST', '/auth/logout', {
        token: session.accessToken,
        body: { refreshToken: session.refreshToken },
        timeoutMs: 5000,
      }).catch(() => {});
    }
    this.writeSession(null);
    return { success: true, message: 'Đã đăng xuất.' };
  }

  public async requestPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.request<any>('POST', '/auth/forgot-password', {
        auth: false,
        body: { email: String(email || '').trim().toLowerCase() },
      });
      return {
        success: true,
        message: res?.message || 'Nếu email tồn tại, mã xác nhận 6 số đã được gửi tới hộp thư.',
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Không gửi được mã xác nhận.' };
    }
  }

  public async resetPasswordWithCode(
    email: string,
    code: string,
    newPassword: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.request<any>('POST', '/auth/reset-password', {
        auth: false,
        body: {
          email: String(email || '').trim().toLowerCase(),
          code: String(code || '').trim(),
          newPassword: String(newPassword || ''),
        },
      });
      return { success: true, message: res?.message || 'Đặt lại mật khẩu thành công!' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Không đặt lại được mật khẩu.' };
    }
  }

  public async updateProfile(displayName: string): Promise<{ success: boolean; message: string }> {
    try {
      await this.request<any>('PATCH', '/users/me', {
        auth: true,
        body: { displayName: String(displayName || '').trim() },
      });
      await this.getStatus();
      return { success: true, message: 'Cập nhật hồ sơ thành công.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Cập nhật hồ sơ thất bại.' };
    }
  }

  public async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await this.request<any>('PATCH', '/users/me/password', {
        auth: true,
        body: { currentPassword, newPassword },
      });
      return { success: true, message: res?.message || 'Đổi mật khẩu thành công.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Đổi mật khẩu thất bại.' };
    }
  }

  public async getAllUsers(): Promise<any[]> {
    try {
      const list = await this.request<any[]>('GET', '/admin/users?limit=200', { auth: true });
      if (!Array.isArray(list)) return [];
      return list.map((u) => {
        const expMs = u.expiresAt ? new Date(u.expiresAt).getTime() : 0;
        const regMs = u.createdAt ? new Date(u.createdAt).getTime() : Date.now();
        const isAdmin = String(u.role || '').toUpperCase() === 'ADMIN' || String(u.role || '').toUpperCase() === 'SUPER_ADMIN';
        const status = String(u.licenseStatus || (isAdmin ? 'APPROVED' : 'UNLICENSED')).toLowerCase();
        const planId = String(u.planId || (isAdmin ? '1y' : 'none'));
        return {
          id: u.id,
          email: u.email,
          fullName: u.displayName || u.email,
          role: isAdmin ? 'admin' : 'user',
          status,
          planId,
          planName: SUBSCRIPTION_PLANS[planId]?.name || (isAdmin ? 'Admin VIP' : 'Chưa mua'),
          registeredAt: regMs,
          registeredAtFormatted: new Date(regMs).toLocaleDateString('vi-VN'),
          expiresAt: expMs,
          expiresAtFormatted: isAdmin ? 'Vô Hạn (Admin VIP)' : expMs > 0 ? new Date(expMs).toLocaleDateString('vi-VN') : 'Chưa kích hoạt',
          licenseKey: u.licenseKey || '',
          isActive: Boolean(u.isActive),
          avatarUrl: u.avatarUrl || undefined,
        };
      });
    } catch {
      return [];
    }
  }

  public async approveUser(userId: string, planId?: string): Promise<{ success: boolean; message: string }> {
    try {
      const plan = (planId && SUBSCRIPTION_PLANS[planId]) || SUBSCRIPTION_PLANS['1m'];
      await this.request('PATCH', `/admin/users/${encodeURIComponent(userId)}/license`, {
        auth: true,
        body: {
          licenseStatus: 'APPROVED',
          isActive: true,
          planId: plan.id,
          durationDays: plan.durationDays,
        },
      });
      return { success: true, message: `Đã phê duyệt tài khoản (${plan.name}).` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Phê duyệt thất bại.' };
    }
  }

  public async rejectUser(userId: string): Promise<{ success: boolean; message: string }> {
    try {
      await this.request('PATCH', `/admin/users/${encodeURIComponent(userId)}/license`, {
        auth: true,
        body: { licenseStatus: 'REJECTED', isActive: false },
      });
      return { success: true, message: 'Đã từ chối tài khoản.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Từ chối thất bại.' };
    }
  }

  public async blockUser(userId: string): Promise<{ success: boolean; message: string }> {
    try {
      await this.request('PATCH', `/admin/users/${encodeURIComponent(userId)}/license`, {
        auth: true,
        body: { licenseStatus: 'BLOCKED', isActive: false },
      });
      return { success: true, message: 'Đã khóa tài khoản.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Khóa tài khoản thất bại.' };
    }
  }

  public async deleteUser(userId: string): Promise<{ success: boolean; message: string }> {
    try {
      await this.request('DELETE', `/admin/users/${encodeURIComponent(userId)}`, { auth: true });
      return { success: true, message: 'Đã xóa tài khoản.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Xóa tài khoản thất bại.' };
    }
  }

  public async extendUserExpiry(userId: string, days: number): Promise<{ success: boolean; message: string }> {
    try {
      const safeDays = Math.max(1, Math.min(3650, Math.round(Number(days) || 30)));
      await this.request('PATCH', `/admin/users/${encodeURIComponent(userId)}/license`, {
        auth: true,
        body: { licenseStatus: 'APPROVED', isActive: true, durationDays: safeDays },
      });
      return { success: true, message: `Đã gia hạn thêm ${safeDays} ngày.` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Gia hạn thất bại.' };
    }
  }

  public async canInstallApps(): Promise<{ allowed: boolean; reason?: string }> {
    const status = await this.getStatus();
    if (!status.isLoggedIn) return { allowed: false, reason: 'Vui lòng đăng nhập để cài đặt ứng dụng.' };
    if (status.isAdmin || status.canAccessApps) return { allowed: true };
    if (status.isPendingApproval) return { allowed: false, reason: 'Tài khoản đang chờ Admin phê duyệt.' };
    return { allowed: false, reason: 'Tài khoản chưa có bản quyền hoặc đã hết hạn. Vui lòng mua gói để sử dụng.' };
  }

  public async resetInstallBlock(_userId: string): Promise<{ success: boolean; message: string }> {
    return { success: true, message: 'Đã đặt lại trạng thái cài đặt.' };
  }

  private lastAutoUninstallAt = 0;

  public async checkAndEnforceExpiry(
    installerService: WindowsAppInstallerService,
  ): Promise<{ isExpired: boolean; autoUninstalled: string[] }> {
    const status = await this.getStatus();
    if (!status.isLoggedIn || !status.isExpired || status.isAdmin) {
      return { isExpired: status.isExpired, autoUninstalled: [] };
    }
    if (this.lastAutoUninstallAt && Date.now() - this.lastAutoUninstallAt <= 3600000) {
      return { isExpired: true, autoUninstalled: [] };
    }

    const autoUninstalled: string[] = [];
    try {
      const all = await installerService.getAllAppsStatus();
      for (const appId of Object.keys(WORKPLACE_APPS)) {
        if (all[appId]?.isInstalled) {
          const r = await installerService.uninstallApp(appId);
          if (r?.success) autoUninstalled.push(appId);
        }
      }
      this.lastAutoUninstallAt = Date.now();
    } catch {}
    return {
      isExpired: true,
      autoUninstalled,
    };
  }
}
