import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as https from 'https';
import * as http from 'http';
import * as net from 'net';
import * as path from 'path';
import * as tls from 'tls';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../../database/prisma.service';

export const MOBILE_PLANS: Record<string, {
  id: '1m' | '3m' | '6m' | '1y';
  name: string;
  durationDays: number;
  durationMs: number;
  amountVnd: number;
  priceFormatted: string;
  badge?: string;
}> = {
  '1m': {
    id: '1m',
    name: 'Gói 1 Tháng Cá Nhân',
    durationDays: 30,
    durationMs: 30 * 86400000,
    amountVnd: 99000,
    priceFormatted: '99.000 VNĐ',
  },
  '3m': {
    id: '3m',
    name: 'Gói 3 Tháng Tiêu Chuẩn',
    durationDays: 90,
    durationMs: 90 * 86400000,
    amountVnd: 269000,
    priceFormatted: '269.000 VNĐ',
    badge: 'PHỔ BIẾN',
  },
  '6m': {
    id: '6m',
    name: 'Gói 6 Tháng Bán Niên',
    durationDays: 180,
    durationMs: 180 * 86400000,
    amountVnd: 499000,
    priceFormatted: '499.000 VNĐ',
    badge: 'TIẾT KIỆM',
  },
  '1y': {
    id: '1y',
    name: 'Gói 1 Năm Trọn Gói VIP',
    durationDays: 365,
    durationMs: 365 * 86400000,
    amountVnd: 899000,
    priceFormatted: '899.000 VNĐ',
    badge: 'TỐI ƯU NHẤT',
  },
};

export const VIETQR_BANK = {
  bankCode: 'VPB',
  bankName: 'VPBank',
  accountNumber: '0869041596',
  accountName: 'TA DUC TOI',
};

const MAX_DATE_MS = 8640000000000000;
const RESET_COOLDOWN_MS = 60 * 1000;
const RESET_MAX_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;
const DEFAULT_RELEASED_AT = '2026-12-20T00:00:00.000Z';

function escHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toEpochMs(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val instanceof Date) return Number.isFinite(val.getTime()) ? val.getTime() : 0;
  if (typeof val === 'object' && val.$date) {
    const parsed = Date.parse(String(val.$date));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizePaymentDoc(doc: any) {
  return {
    ...doc,
    id: String(doc._id || doc.id || ''),
    createdAt: toEpochMs(doc.createdAt),
    updatedAt: toEpochMs(doc.updatedAt),
    ...(doc.confirmedSentAt ? { confirmedSentAt: toEpochMs(doc.confirmedSentAt) } : {}),
    ...(doc.resolvedAt ? { resolvedAt: toEpochMs(doc.resolvedAt) } : {}),
  };
}

function isAdminRole(role: unknown): boolean {
  const r = String(role || '').toUpperCase();
  return r === 'ADMIN' || r === 'SUPER_ADMIN';
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function buildVietQrUrl(amountVnd: number, addInfo: string): string {
  const params = new URLSearchParams({
    amount: String(Math.max(0, Math.round(amountVnd))),
    addInfo,
    accountName: VIETQR_BANK.accountName,
  });
  return `https://img.vietqr.io/image/${VIETQR_BANK.bankCode}-${VIETQR_BANK.accountNumber}-compact2.png?${params.toString()}`;
}

@Injectable()
export class MobileService {
  private readonly logger = new Logger(MobileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private async issueTokens(user: any) {
    const secret = this.configService.get<string>('jwt.secret');
    if (!secret) {
      throw new InternalServerErrorException('JWT_SECRET is not configured');
    }
    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.configService.get<string>('jwt.accessExpiry') || '15m',
      secret,
    });
    const refreshToken = uuidv4();
    const rawRefresh = String(this.configService.get<string>('jwt.refreshExpiry') || '30d');
    const daysMatch = rawRefresh.match(/^(\d+)d$/i);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + (daysMatch ? Math.max(1, parseInt(daysMatch[1], 10)) : 30));

    await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshToken,
        deviceInfo: 'android-mobile',
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  }

  public formatLicenseStatus(user: any) {
    const isAdmin = isAdminRole(user.role);
    const status = String(user.licenseStatus || (isAdmin ? 'APPROVED' : 'UNLICENSED')).toLowerCase();
    const rawExp = toEpochMs(user.expiresAt);
    const expiresMs = rawExp > 0 ? rawExp : isAdmin ? MAX_DATE_MS : 0;
    const isApproved = status === 'approved' || isAdmin;
    const isExpired = !isApproved || (!isAdmin && Date.now() >= expiresMs);
    const canAccessApps = isAdmin || (isApproved && !isExpired);
    const remainingMs = isAdmin ? MAX_DATE_MS : isApproved ? Math.max(0, expiresMs - Date.now()) : 0;
    const rawCreated = toEpochMs(user.createdAt);
    const rawApproved = toEpochMs(user.approvedAt);
    const isTrial = !isAdmin && String(user.planId || '').toLowerCase() === 'trial_3d';
    const days = isAdmin ? 0 : Math.floor(remainingMs / 86400000);
    const hours = isAdmin ? 0 : Math.floor((remainingMs % 86400000) / 3600000);
    const minutes = isAdmin ? 0 : Math.floor((remainingMs % 3600000) / 60000);
    const seconds = isAdmin ? 0 : Math.floor((remainingMs % 60000) / 1000);
    const planObj = user.planId && MOBILE_PLANS[user.planId]
      ? MOBILE_PLANS[user.planId]
      : {
          id: user.planId || 'none',
          name: isAdmin
            ? 'Gói VIP Quản trị viên'
            : isTrial
              ? 'Dùng thử 3 Ngày Miễn phí'
              : 'Chưa mua bản quyền',
        };

    return {
      isLoggedIn: true,
      isAdmin,
      isUnlicensed: !isAdmin && status === 'unlicensed',
      isPendingApproval: !isAdmin && status === 'pending',
      isExpired,
      isTrial,
      canAccessApps,
      requiresPurchase: !canAccessApps,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.displayName || user.email,
        role: isAdmin ? 'admin' : 'user',
        status,
        planId: planObj.id,
        planName: planObj.name,
        avatarUrl: user.avatarUrl || undefined,
        registeredAt: rawCreated || Date.now(),
        registeredAtFormatted: rawCreated > 0 ? new Date(rawCreated).toLocaleDateString('vi-VN') : '',
        approvedAt: rawApproved > 0 ? rawApproved : undefined,
        issuedBy: user.issuedBy || 'Talos Office Cloud',
        authProvider: user.authProvider === 'google' ? 'google' : 'local',
        expiresAt: expiresMs,
        expiresAtFormatted: isAdmin
          ? 'Vô Hạn (Admin VIP)'
          : expiresMs > 0
            ? new Date(expiresMs).toLocaleDateString('vi-VN')
            : 'Chưa kích hoạt',
        licenseKey: user.licenseKey || '',
      },
      timeRemaining: {
        totalMs: remainingMs,
        days,
        hours,
        minutes,
        seconds,
        formatted: isAdmin
          ? 'Vô hạn (Admin VIP)'
          : !canAccessApps
            ? status === 'pending'
              ? 'Đang chờ duyệt'
              : status === 'unlicensed'
                ? 'Chưa có bản quyền'
                : 'Đã hết hạn'
            : days > 0
              ? `${days} ngày ${hours} giờ còn lại`
              : `${hours} giờ ${minutes} phút còn lại`,
      },
    };
  }

  private async getSystemConfigDoc(id: string): Promise<any | null> {
    try {
      const res: any = await (this.prisma as any).$runCommandRaw({
        find: 'SystemConfig',
        filter: { _id: id },
        limit: 1,
      });
      const docs = res?.cursor?.firstBatch || [];
      return docs[0]?.config || null;
    } catch (err: any) {
      this.logger.warn(`Failed reading SystemConfig.${id}: ${err?.message || err}`);
      return null;
    }
  }

  private httpJson(
    urlStr: string,
    opts: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string; timeoutMs?: number },
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      let u: URL;
      try {
        u = new URL(urlStr);
      } catch (e) {
        reject(new Error(`Invalid URL: ${urlStr}`));
        return;
      }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') {
        reject(new Error(`Unsupported URL protocol: ${u.protocol}`));
        return;
      }
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.request(
        {
          hostname: u.hostname,
          port: u.port || (u.protocol === 'https:' ? 443 : 80),
          path: `${u.pathname}${u.search}`,
          method: opts.method,
          headers: opts.headers || {},
          timeout: opts.timeoutMs || 25000,
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf-8');
          res.on('data', (c) => { raw += c; });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(raw || '{}');
              if ((res.statusCode || 500) >= 400) {
                reject(
                  Object.assign(
                    new Error(
                      parsed?.error_description ||
                        parsed?.error?.message ||
                        parsed?.error ||
                        `HTTP ${res.statusCode}`,
                    ),
                    { statusCode: res.statusCode },
                  ),
                );
              } else {
                resolve(parsed);
              }
            } catch {
              reject(Object.assign(new Error(`Invalid JSON response (HTTP ${res.statusCode})`), { statusCode: res.statusCode }));
            }
          });
        },
      );
      req.on('timeout', () => req.destroy(new Error('Upstream request timeout')));
      req.on('error', reject);
      if (opts.body) req.write(opts.body);
      req.end();
    });
  }

  private async resolveSmtpConfig() {
    const envHost = String(process.env.SMTP_HOST || '').trim();
    const envUser = String(process.env.SMTP_USER || '').trim();
    const envPass = String(process.env.SMTP_PASS || '').trim();
    if (envHost && envUser && envPass) {
      const port = Number(String(process.env.SMTP_PORT || '465').trim()) || 465;
      const rawSec = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
      const secure = rawSec ? rawSec === 'true' || rawSec === '1' : port === 465;
      const from = String(process.env.SMTP_FROM || `Talos Office <${envUser}>`).trim();
      return { host: envHost, user: envUser, pass: envPass, port, secure, from };
    }

    const dbCfg = await this.getSystemConfigDoc('smtp_config');
    const host = String(dbCfg?.host || '').trim();
    const user = String(dbCfg?.user || '').trim();
    const pass = String(dbCfg?.pass || '').trim();
    if (!host || !user || !pass) return null;
    const port = Number(dbCfg?.port || 465) || 465;
    const secure = typeof dbCfg?.secure === 'boolean' ? dbCfg.secure : port === 465;
    const from = String(dbCfg?.from || `Talos Office <${user}>`).trim();
    return { host, user, pass, port, secure, from };
  }

  private async sendSmtpEmail(to: string, subject: string, html: string, text: string): Promise<boolean> {
    const cfg = await this.resolveSmtpConfig();
    if (!cfg) return false;

    const cleanTo = String(to || '').trim();
    if (!EMAIL_RE.test(cleanTo) || /[\r\n]/.test(cleanTo) || /[\r\n]/.test(cfg.from)) {
      throw new Error('Invalid email address header');
    }

    const extractAddr = (s: string) => (s.match(/<([^>]+)>/)?.[1] || s).trim();
    const mailFrom = extractAddr(cfg.from);
    if (!EMAIL_RE.test(mailFrom) || /[\r\n]/.test(mailFrom)) {
      throw new Error('Invalid SMTP_FROM address');
    }

    const encWord = (s: string) => `=?UTF-8?B?${Buffer.from(s.replace(/[\r\n]+/g, ' '), 'utf-8').toString('base64')}?=`;
    const encFrom = (s: string) => {
      const m = s.match(/^(.*)<([^>]+)>$/);
      if (!m) return s.trim();
      return `${encWord(m[1].trim().replace(/^"|"$/g, ''))} <${m[2].trim()}>`;
    };
    const b64Wrap = (s: string) => (Buffer.from(s, 'utf-8').toString('base64').match(/.{1,76}/g) || []).join('\r\n');
    const boundary = `----=_TalosMob_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const mime = [
      `From: ${encFrom(cfg.from)}`,
      `To: <${cleanTo}>`,
      `Subject: ${encWord(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      '',
      b64Wrap(text),
      '',
      `--${boundary}`,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      '',
      b64Wrap(html),
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n').replace(/^\./gm, '..');

    let socket: net.Socket | tls.TLSSocket = cfg.secure
      ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host, rejectUnauthorized: true })
      : net.connect({ host: cfg.host, port: cfg.port });

    let buf = '';
    let lines: string[] = [];
    const waiters: Array<{ res: (v: { code: number; text: string }) => void; rej: (e: Error) => void }> = [];

    const onData = (chunk: Buffer) => {
      buf += chunk.toString('utf-8');
      let idx: number;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).replace(/\r$/, '');
        buf = buf.slice(idx + 1);
        if (!line) continue;
        lines.push(line);
        if (/^\d{3} /.test(line)) {
          const code = parseInt(line.slice(0, 3), 10);
          const out = { code, text: lines.join('\n') };
          lines = [];
          waiters.shift()?.res(out);
        }
      }
    };
    let closedErr: Error | null = null;
    const onError = (e: Error) => {
      closedErr = e;
      while (waiters.length) waiters.shift()?.rej(e);
    };
    const onClose = () => {
      if (!closedErr) closedErr = new Error('SMTP connection closed unexpectedly');
      while (waiters.length) waiters.shift()?.rej(closedErr);
    };

    const attachSocket = (sock: net.Socket | tls.TLSSocket) => {
      sock.on('data', onData);
      sock.on('error', onError);
      sock.on('close', onClose);
    };
    const detachSocket = (sock: net.Socket | tls.TLSSocket) => {
      sock.removeListener('data', onData);
      sock.removeListener('error', onError);
      sock.removeListener('close', onClose);
    };

    attachSocket(socket);
    await new Promise<void>((res, rej) => {
      const onConnect = () => {
        socket.removeListener('error', rej);
        res();
      };
      socket.once(cfg.secure ? 'secureConnect' : 'connect', onConnect);
      socket.once('error', rej);
      socket.setTimeout(15000, () => socket.destroy(new Error('SMTP timeout')));
    });

    const wait = () => {
      if (closedErr) return Promise.reject(closedErr);
      return new Promise<{ code: number; text: string }>((res, rej) => waiters.push({ res, rej }));
    };
    const cmd = async (line: string, codes: number[]) => {
      socket.write(`${line}\r\n`);
      const r = await wait();
      if (!codes.includes(r.code)) throw new Error(`SMTP ${r.code}: ${r.text}`);
      return r;
    };

    let succeeded = false;
    try {
      const g = await wait();
      if (g.code !== 220) throw new Error(`SMTP greeting ${g.code}`);
      let ehlo = await cmd('EHLO talos-office.local', [250]);

      if (!cfg.secure) {
        if (!/STARTTLS/i.test(ehlo.text) && cfg.port !== 587) {
          throw new Error('SMTP server does not advertise STARTTLS; refusing plaintext AUTH');
        }
        await cmd('STARTTLS', [220]);
        socket.setTimeout(0);
        detachSocket(socket);
        const tlsSock = tls.connect({ socket, servername: cfg.host, rejectUnauthorized: true });
        await new Promise<void>((res, rej) => {
          const onSec = () => {
            tlsSock.removeListener('error', rej);
            res();
          };
          tlsSock.once('secureConnect', onSec);
          tlsSock.once('error', rej);
          tlsSock.setTimeout(15000, () => tlsSock.destroy(new Error('SMTP STARTTLS timeout')));
        });
        socket = tlsSock;
        buf = '';
        lines = [];
        closedErr = null;
        attachSocket(socket);
        ehlo = await cmd('EHLO talos-office.local', [250]);
      }

      await cmd('AUTH LOGIN', [334]);
      await cmd(Buffer.from(cfg.user).toString('base64'), [334]);
      await cmd(Buffer.from(cfg.pass).toString('base64'), [235]);
      await cmd(`MAIL FROM:<${mailFrom}>`, [250]);
      await cmd(`RCPT TO:<${cleanTo}>`, [250, 251]);
      await cmd('DATA', [354]);
      socket.write(`${mime}\r\n.\r\n`);
      const dr = await wait();
      if (dr.code !== 250) throw new Error(`SMTP DATA ${dr.code}`);
      try { await cmd('QUIT', [221]); } catch {}
      succeeded = true;
      return true;
    } finally {
      try {
        if (succeeded) socket.end();
        else socket.destroy();
      } catch {}
    }
  }

  private async getAllowedGoogleClientIds(): Promise<string[]> {
    const ids = new Set<string>();
    for (const raw of [
      process.env.GOOGLE_ANDROID_CLIENT_ID,
      process.env.GOOGLE_WEB_CLIENT_ID,
      process.env.GOOGLE_CLIENT_ID,
    ]) {
      const clean = String(raw || '').trim();
      if (clean) ids.add(clean);
    }
    if (ids.size === 0) {
      const dbCfg = await this.getSystemConfigDoc('google_oauth_config');
      for (const raw of [dbCfg?.clientId, dbCfg?.androidClientId, dbCfg?.webClientId]) {
        const clean = String(raw || '').trim();
        if (clean) ids.add(clean);
      }
    }
    return Array.from(ids);
  }

  async getDesktopGoogleOAuthConfig() {
    let clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
      const dbCfg = await this.getSystemConfigDoc('google_oauth_config');
      clientId = String(dbCfg?.clientId || '').trim();
    }
    if (!clientId) {
      return { configured: false, clientId: null };
    }
    // SECURITY: Never return clientSecret to desktop clients.
    return { configured: true, clientId };
  }

  private async upsertGoogleUser(profile: {
    googleId: string;
    email: string;
    fullName: string;
    avatarUrl?: string | null;
  }) {
    const email = String(profile.email || '').trim().toLowerCase();
    const googleId = String(profile.googleId || '').trim();
    let user = await this.prisma.user.findUnique({ where: { email } });
    const now = new Date();
    if (user) {
      const status = String(user.licenseStatus || '').toUpperCase();
      if (!user.isActive || status === 'BLOCKED' || status === 'REJECTED') {
        throw new ForbiddenException('Tài khoản đã bị khóa hoặc từ chối.');
      }
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          avatarUrl: profile.avatarUrl || user.avatarUrl,
          displayName: user.displayName || profile.fullName || email.split('@')[0],
          lastLoginAt: now,
        },
      });
    } else {
      user = await this.prisma.user.create({
        data: {
          email,
          passwordHash: '',
          displayName: profile.fullName || email.split('@')[0],
          avatarUrl: profile.avatarUrl || null,
          role: 'USER',
          isActive: true,
          licenseStatus: 'UNLICENSED',
          planId: 'none',
          expiresAt: new Date(0),
          lastLoginAt: now,
        },
      });
    }
    await (this.prisma as any).$runCommandRaw({
      update: 'User',
      updates: [{
        q: { _id: user.id },
        u: { $set: { googleId, authProvider: 'google' } },
      }],
    }).catch(() => {});

    const tokens = await this.issueTokens(user);
    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName || user.email,
        role: user.role,
        avatarUrl: user.avatarUrl || undefined,
      },
      licenseStatus: this.formatLicenseStatus(user),
    };
  }

  async exchangeGoogleAuthCode(dto: { code: string; redirectUri: string; codeVerifier: string }) {
    const code = String(dto?.code || '').trim();
    const redirectUri = String(dto?.redirectUri || '').trim();
    const codeVerifier = String(dto?.codeVerifier || '').trim();
    if (!code || !redirectUri || !codeVerifier) {
      throw new BadRequestException('code, redirectUri, and codeVerifier are required');
    }
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/oauth\/callback$/.test(redirectUri)) {
      throw new BadRequestException('redirectUri không hợp lệ.');
    }

    let clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
    let clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId) {
      const dbCfg = await this.getSystemConfigDoc('google_oauth_config');
      clientId = String(dbCfg?.clientId || '').trim();
      if (!clientSecret) clientSecret = String(dbCfg?.clientSecret || '').trim();
    }
    if (!clientId) {
      throw new InternalServerErrorException('Google OAuth desktop client ID is not configured on server');
    }

    const params = new URLSearchParams({
      code,
      client_id: clientId,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    });
    if (clientSecret) params.set('client_secret', clientSecret);

    const tokenRes = await this.httpJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    }).catch((err) => {
      throw new UnauthorizedException(`Google token exchange failed: ${err?.message || err}`);
    });

    const accessToken = tokenRes?.access_token;
    if (!accessToken || typeof accessToken !== 'string') {
      throw new UnauthorizedException('Không nhận được access_token từ Google.');
    }

    const userInfo = await this.httpJson('https://openidconnect.googleapis.com/v1/userinfo', {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    }).catch((err) => {
      throw new UnauthorizedException(`Google userinfo failed: ${err?.message || err}`);
    });

    const email = String(userInfo?.email || '').trim().toLowerCase();
    const googleId = String(userInfo?.sub || '').trim();
    if (!email || !googleId || userInfo?.email_verified === false) {
      throw new UnauthorizedException('Google account email is not verified');
    }

    return this.upsertGoogleUser({
      googleId,
      email,
      fullName: String(userInfo?.name || email.split('@')[0]).trim(),
      avatarUrl: typeof userInfo?.picture === 'string' ? userInfo.picture : null,
    });
  }

  // ── Google Sign-In Verification (Android / Desktop ID Token) ───────────────
  async loginWithGoogleIdToken(idToken: string) {
    if (!idToken || typeof idToken !== 'string') {
      throw new BadRequestException('idToken is required');
    }

    const allowedClientIds = await this.getAllowedGoogleClientIds();
    if (allowedClientIds.length === 0) {
      throw new InternalServerErrorException('Google OAuth client IDs are not configured on server');
    }

    const tokenInfo = await this.httpJson(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { method: 'GET' },
    ).catch((err) => {
      throw new UnauthorizedException(`Invalid Google idToken: ${err?.message || err}`);
    });

    const email = String(tokenInfo?.email || '').trim().toLowerCase();
    const googleId = String(tokenInfo?.sub || '').trim();
    const aud = String(tokenInfo?.aud || '').trim();
    const iss = String(tokenInfo?.iss || '').trim();

    if (!email || !googleId || String(tokenInfo?.email_verified) !== 'true') {
      throw new UnauthorizedException('Google account email is not verified');
    }
    if (iss && iss !== 'accounts.google.com' && iss !== 'https://accounts.google.com') {
      throw new UnauthorizedException('Google token issuer mismatch');
    }
    if (!allowedClientIds.includes(aud)) {
      throw new UnauthorizedException('Google token audience mismatch');
    }

    return this.upsertGoogleUser({
      googleId,
      email,
      fullName: String(tokenInfo.name || email.split('@')[0]).trim(),
      avatarUrl: tokenInfo.picture || null,
    });
  }

  // ── Password Reset (6-digit SHA-256 code via Gmail SMTP) ───────────────────
  async requestPasswordReset(email: string) {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean || !EMAIL_RE.test(clean)) {
      throw new BadRequestException('Vui lòng nhập email hợp lệ.');
    }
    const generic = {
      success: true,
      message: 'Nếu email tồn tại, mã xác nhận 6 số đã được gửi tới hộp thư (hiệu lực 15 phút).',
    };

    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'User',
      filter: { email: clean },
      limit: 1,
    });
    const rawUser = res?.cursor?.firstBatch?.[0];
    if (!rawUser) return generic;

    const status = String(rawUser.licenseStatus || '').toUpperCase();
    if (rawUser.isActive === false || status === 'BLOCKED' || status === 'REJECTED') {
      return generic;
    }

    const lastReqMs = toEpochMs(rawUser.resetRequestedAt);
    if (lastReqMs > 0 && Date.now() - lastReqMs < RESET_COOLDOWN_MS) {
      return generic;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const resetCodeHash = crypto.createHash('sha256').update(code).digest('hex');
    const nowIso = new Date().toISOString();
    const resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    await (this.prisma as any).$runCommandRaw({
      update: 'User',
      updates: [{
        q: { _id: rawUser._id },
        u: {
          $set: {
            resetCodeHash,
            resetCodeExpiresAt: { $date: resetCodeExpiresAt },
            resetRequestedAt: { $date: nowIso },
            resetAttempts: 0,
            updatedAt: { $date: nowIso },
          },
        },
      }],
    });

    try {
      const sent = await this.sendSmtpEmail(
        clean,
        `[Talos Office] Mã xác nhận đặt lại mật khẩu: ${code}`,
        `<div style="font-family:Arial,sans-serif;padding:20px"><h2>Talos Office</h2><p>Mã xác nhận 6 số đặt lại mật khẩu của bạn là:</p><div style="font-size:28px;font-weight:800;letter-spacing:8px;color:#2563eb;padding:12px 0">${escHtml(code)}</div><p>Mã có hiệu lực trong 15 phút.</p></div>`,
        `Ma xac nhan dat lai mat khau Talos Office: ${code} (hieu luc 15 phut).`,
      );
      if (!sent) {
        this.logger.warn(`SMTP not configured; password reset email skipped for ${clean}`);
      }
    } catch (err: any) {
      this.logger.error(`Password reset email failed for ${clean}: ${err?.message || err}`);
    }
    return generic;
  }

  async resetPasswordWithCode(email: string, code: string, newPassword: string) {
    const clean = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').trim();
    if (!EMAIL_RE.test(clean) || !/^\d{6}$/.test(cleanCode) || !newPassword || newPassword.length < 6) {
      throw new BadRequestException('Email, mã 6 số hoặc mật khẩu mới (≥6 ký tự) không hợp lệ.');
    }

    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'User',
      filter: { email: clean },
      limit: 1,
    });
    const rawUser = res?.cursor?.firstBatch?.[0];
    if (!rawUser?.resetCodeHash || !rawUser?.resetCodeExpiresAt) {
      throw new BadRequestException('Mã xác nhận không hợp lệ hoặc chưa được yêu cầu.');
    }

    const expMs = toEpochMs(rawUser.resetCodeExpiresAt);
    if (!Number.isFinite(expMs) || expMs < Date.now()) {
      throw new BadRequestException('Mã xác nhận đã hết hạn.');
    }

    // Atomically consume an attempt BEFORE verifying hash so concurrent guesses cannot bypass lockout
    const incRes: any = await (this.prisma as any).$runCommandRaw({
      update: 'User',
      updates: [{
        q: {
          _id: rawUser._id,
          resetCodeHash: rawUser.resetCodeHash,
          $or: [{ resetAttempts: { $lt: RESET_MAX_ATTEMPTS } }, { resetAttempts: { $exists: false } }],
        },
        u: { $inc: { resetAttempts: 1 } },
      }],
    });
    if (Number(incRes?.nModified ?? incRes?.n ?? 0) !== 1) {
      await (this.prisma as any).$runCommandRaw({
        update: 'User',
        updates: [{
          q: { _id: rawUser._id },
          u: { $unset: { resetCodeHash: '', resetCodeExpiresAt: '', resetRequestedAt: '', resetAttempts: '' } },
        }],
      });
      throw new BadRequestException('Đã vượt quá số lần thử sai. Vui lòng yêu cầu mã mới.');
    }

    const expected = Buffer.from(String(rawUser.resetCodeHash), 'hex');
    const actual = Buffer.from(crypto.createHash('sha256').update(cleanCode).digest('hex'), 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      if (Number(rawUser.resetAttempts || 0) + 1 >= RESET_MAX_ATTEMPTS) {
        await (this.prisma as any).$runCommandRaw({
          update: 'User',
          updates: [{
            q: { _id: rawUser._id },
            u: { $unset: { resetCodeHash: '', resetCodeExpiresAt: '', resetRequestedAt: '', resetAttempts: '' } },
          }],
        });
      }
      throw new BadRequestException('Mã xác nhận không chính xác.');
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updRes: any = await (this.prisma as any).$runCommandRaw({
      update: 'User',
      updates: [{
        q: { _id: rawUser._id, resetCodeHash: rawUser.resetCodeHash },
        u: {
          $set: { passwordHash, updatedAt: { $date: new Date().toISOString() } },
          $unset: { resetCodeHash: '', resetCodeExpiresAt: '', resetRequestedAt: '', resetAttempts: '' },
        },
      }],
    });
    if (Number(updRes?.nModified ?? updRes?.n ?? 0) !== 1) {
      throw new BadRequestException('Mã xác nhận đã được sử dụng hoặc hết hạn.');
    }
    // Revoke existing sessions after password change
    await this.prisma.session.deleteMany({ where: { userId: String(rawUser._id) } }).catch(() => {});
    return { success: true, message: 'Đặt lại mật khẩu thành công!' };
  }

  // ── License Status & Plans ────────────────────────────────────────────────
  async getLicenseStatus(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    return {
      ...this.formatLicenseStatus(user),
      plans: Object.values(MOBILE_PLANS),
      bank: VIETQR_BANK,
    };
  }

  // ── VietQR VPBank Payment Requests ────────────────────────────────────────
  async createPaymentRequest(userId: string, planId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    const uStatus = String(user.licenseStatus || '').toUpperCase();
    if (!user.isActive || uStatus === 'BLOCKED' || uStatus === 'REJECTED') {
      throw new ForbiddenException('Tài khoản đang bị khóa hoặc từ chối.');
    }
    const plan = MOBILE_PLANS[planId];
    if (!plan) throw new BadRequestException('Gói bản quyền không hợp lệ.');

    const nowIso = new Date().toISOString();
    let doc: any = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = `TL${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const qrUrl = buildVietQrUrl(plan.amountVnd, id);
      const candidate = {
        _id: id,
        userId: user.id,
        email: user.email,
        fullName: user.displayName || user.email,
        planId: plan.id,
        planName: plan.name,
        amountVnd: plan.amountVnd,
        transferContent: id,
        bankCode: VIETQR_BANK.bankCode,
        bankName: VIETQR_BANK.bankName,
        accountNumber: VIETQR_BANK.accountNumber,
        accountName: VIETQR_BANK.accountName,
        qrUrl,
        status: 'pending',
        createdAt: { $date: nowIso },
        updatedAt: { $date: nowIso },
      };

      try {
        const insertRes: any = await (this.prisma as any).$runCommandRaw({
          insert: 'PaymentRequests',
          documents: [candidate],
        });
        const dupWriteErr = Array.isArray(insertRes?.writeErrors)
          && insertRes.writeErrors.some((e: any) => Number(e?.code) === 11000);
        if (dupWriteErr) {
          continue;
        }
        doc = candidate;
        break;
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (err?.code === 11000 || /E11000/i.test(msg)) {
          continue;
        }
        throw err;
      }
    }
    if (!doc) {
      throw new ConflictException('Không thể tạo mã đơn thanh toán duy nhất, vui lòng thử lại.');
    }

    return {
      success: true,
      request: normalizePaymentDoc(doc),
    };
  }

  async upgradeAdminSelf(userId: string, role: string, planId: string) {
    if (!isAdminRole(role)) {
      throw new ForbiddenException('Vui lòng quét mã QR chuyển khoản VPBank và bấm "Tôi đã thanh toán" để Admin duyệt kích hoạt gói.');
    }
    const plan = MOBILE_PLANS[planId];
    if (!plan) throw new BadRequestException('Gói bản quyền không hợp lệ.');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản.');
    const rawExpMs = user.expiresAt instanceof Date ? user.expiresAt.getTime() : 0;
    const isInfinite = rawExpMs >= MAX_DATE_MS;
    const nextExp = isInfinite ? user.expiresAt : new Date(Math.min(Math.max(rawExpMs, Date.now()) + plan.durationMs, MAX_DATE_MS));
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        planId: plan.id,
        licenseStatus: 'APPROVED',
        isActive: true,
        ...(isInfinite ? {} : { expiresAt: nextExp }),
      },
    });
    return { success: true, message: `Gia hạn thành công gói ${plan.name}.` };
  }

  async confirmPaymentSent(userId: string, requestId: string, source?: 'desktop' | 'android') {
    const cleanId = String(requestId || '').trim();
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      filter: { _id: cleanId },
      limit: 1,
    });
    const doc = res?.cursor?.firstBatch?.[0];
    if (!doc || doc.userId !== userId) {
      throw new NotFoundException('Không tìm thấy đơn thanh toán.');
    }
    if (doc.status === 'approved') {
      throw new ConflictException('Đơn thanh toán này đã được duyệt.');
    }
    if (doc.status === 'rejected') {
      throw new ConflictException('Đơn thanh toán này đã bị từ chối.');
    }
    if (doc.status === 'approving') {
      throw new ConflictException('Đơn thanh toán đang được Admin xử lý.');
    }
    if (doc.status === 'awaiting_approval') {
      return {
        success: true,
        message: `Đơn ${doc._id} đã được gửi tới Admin, vui lòng chờ duyệt.`,
        request: normalizePaymentDoc(doc),
      };
    }

    const nowIso = new Date().toISOString();
    const upd: any = await (this.prisma as any).$runCommandRaw({
      update: 'PaymentRequests',
      updates: [{
        q: { _id: doc._id, status: 'pending' },
        u: { $set: { status: 'awaiting_approval', confirmedSentAt: { $date: nowIso }, updatedAt: { $date: nowIso } } },
      }],
    });

    if ((upd?.nModified ?? upd?.n ?? 0) === 1) {
      try {
        const adminEmail = String(process.env.ADMIN_NOTIFY_EMAIL || process.env.SMTP_USER || '').trim();
        if (adminEmail && EMAIL_RE.test(adminEmail)) {
          const sourceLabel = source === 'desktop' ? 'Talos Office Desktop (PC)' : 'Talos Office Android';
          await this.sendSmtpEmail(
            adminEmail,
            `[Talos Office] Yêu cầu duyệt thanh toán ${doc.transferContent}`,
            `<div style="font-family:Arial,sans-serif;padding:20px"><h3>Đơn thanh toán mới (${escHtml(sourceLabel)})</h3><p><b>Mã đơn:</b> ${escHtml(doc._id)}</p><p><b>Tài khoản:</b> ${escHtml(doc.fullName)} (${escHtml(doc.email)})</p><p><b>Gói:</b> ${escHtml(doc.planName)}</p><p><b>Số tiền:</b> ${escHtml(Number(doc.amountVnd).toLocaleString('vi-VN'))} VNĐ</p><p>Mở Talos Office Desktop → Quản trị & Duyệt → Đơn thanh toán để kích hoạt.</p></div>`,
            `Don thanh toan (${sourceLabel}) ${doc._id} - ${doc.email} - ${doc.planName} - ${doc.amountVnd} VND`,
          );
        }
      } catch (err: any) {
        this.logger.warn(`Admin payment email failed: ${err?.message || err}`);
      }
    }

    return {
      success: true,
      message: `Đã gửi yêu cầu xác nhận đơn ${doc._id} tới Admin.`,
      request: normalizePaymentDoc({ ...doc, status: 'awaiting_approval', confirmedSentAt: { $date: nowIso }, updatedAt: { $date: nowIso } }),
    };
  }

  async listAdminPayments(role: string) {
    if (!isAdminRole(role)) {
      throw new ForbiddenException('Chỉ Admin mới có quyền.');
    }
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      sort: { createdAt: -1 },
      limit: 200,
    });
    return (res?.cursor?.firstBatch || []).map(normalizePaymentDoc);
  }

  private async approvePaymentDoc(
    doc: any,
    meta?: { approvedBy?: string; paymentRef?: string },
  ) {
    if (!doc) throw new NotFoundException('Không tìm thấy đơn thanh toán.');
    if (doc.status === 'approved') {
      throw new ConflictException(`Đơn ${doc._id} đã được duyệt trước đó.`);
    }
    if (doc.status === 'rejected') {
      throw new ConflictException(`Đơn ${doc._id} đã bị từ chối.`);
    }

    const plan = MOBILE_PLANS[doc.planId];
    if (!plan) throw new BadRequestException('Gói không hợp lệ.');

    // Atomically claim the payment request so concurrent calls cannot double-credit
    const nowIso = new Date().toISOString();
    const claim: any = await (this.prisma as any).$runCommandRaw({
      update: 'PaymentRequests',
      updates: [{
        q: { _id: doc._id, status: { $in: ['pending', 'awaiting_approval'] } },
        u: { $set: { status: 'approving', approvingAt: { $date: nowIso }, updatedAt: { $date: nowIso } } },
      }],
    });
    const claimed = Number(claim?.nModified ?? claim?.n ?? 0);
    if (claimed !== 1) {
      throw new ConflictException(`Đơn ${doc._id} đang được xử lý hoặc đã hoàn tất.`);
    }

    let userUpdated = false;
    try {
      const target = await this.prisma.user.findUnique({ where: { id: doc.userId } });
      if (!target) throw new NotFoundException('Không tìm thấy user.');

      const rawExpMs = target.expiresAt instanceof Date ? target.expiresAt.getTime() : 0;
      const safeExpMs = Number.isFinite(rawExpMs) ? rawExpMs : 0;
      const baseMs = Math.max(safeExpMs, Date.now());
      const nextExp = new Date(Math.min(baseMs + plan.durationMs, MAX_DATE_MS));
      const isAdmin = isAdminRole(target.role);

      await this.prisma.user.update({
        where: { id: target.id },
        data: {
          licenseStatus: 'APPROVED',
          isActive: true,
          planId: plan.id,
          approvedAt: new Date(),
          ...(isAdmin ? {} : { expiresAt: nextExp }),
          licenseKey: target.licenseKey || `WPS-2026-${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
        },
      });
      userUpdated = true;
      await (this.prisma as any).$runCommandRaw({
        update: 'User',
        updates: [{ q: { _id: target.id }, u: { $unset: { lastAutoUninstallAt: '' } } }],
      }).catch(() => {});

      const resolvedIso = new Date().toISOString();
      const setFields: Record<string, any> = {
        status: 'approved',
        resolvedAt: { $date: resolvedIso },
        updatedAt: { $date: resolvedIso },
      };
      if (meta?.approvedBy) setFields.approvedBy = meta.approvedBy;
      if (meta?.paymentRef) setFields.paymentRef = meta.paymentRef;

      await (this.prisma as any).$runCommandRaw({
        update: 'PaymentRequests',
        updates: [{
          q: { _id: doc._id },
          u: {
            $set: setFields,
            $unset: { approvingAt: '' },
          },
        }],
      });
      return { success: true, message: `Đã duyệt đơn ${doc._id} cho ${doc.email}.` };
    } catch (err) {
      // ONLY roll back claim if User update did NOT already succeed (prevents double-credit!)
      if (!userUpdated) {
        await (this.prisma as any).$runCommandRaw({
          update: 'PaymentRequests',
          updates: [{
            q: { _id: doc._id, status: 'approving' },
            u: {
              $set: { status: doc.status || 'awaiting_approval', updatedAt: { $date: new Date().toISOString() } },
              $unset: { approvingAt: '' },
            },
          }],
        }).catch(() => {});
      }
      throw err;
    }
  }

  async approveAdminPayment(role: string, requestId: string) {
    if (!isAdminRole(role)) {
      throw new ForbiddenException('Chỉ Admin mới có quyền.');
    }
    const cleanId = String(requestId || '').trim();
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      filter: { _id: cleanId },
      limit: 1,
    });
    const doc = res?.cursor?.firstBatch?.[0];
    return this.approvePaymentDoc(doc, { approvedBy: 'admin' });
  }

  private verifyWebhookSecret(authHeader?: string, secretHeader?: string): void {
    const configured = String(process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    if (!configured) {
      throw new ServiceUnavailableException('Payment webhook secret is not configured');
    }

    let provided = '';
    if (typeof authHeader === 'string' && authHeader.trim()) {
      const m = authHeader.trim().match(/^(?:Apikey|Bearer)\s+(.+)$/i);
      if (m) provided = m[1].trim();
    }
    if (!provided && typeof secretHeader === 'string' && secretHeader.trim()) {
      provided = secretHeader.trim();
    }
    if (!provided) {
      throw new UnauthorizedException('Invalid webhook credentials');
    }

    const expectedDigest = crypto.createHash('sha256').update(configured).digest();
    const actualDigest = crypto.createHash('sha256').update(provided).digest();
    if (!crypto.timingSafeEqual(expectedDigest, actualDigest)) {
      throw new UnauthorizedException('Invalid webhook credentials');
    }
  }

  async handlePaymentWebhook(
    authHeader: string | undefined,
    secretHeader: string | undefined,
    body: Record<string, any>,
  ) {
    this.verifyWebhookSecret(authHeader, secretHeader);

    if (body?.transferType && String(body.transferType).toLowerCase() !== 'in') {
      return { success: true, matched: false, ignored: true, reason: 'non-incoming transfer' };
    }

    const content = String(body?.content ?? body?.description ?? '').trim();
    const rawAmount = body?.transferAmount ?? body?.amount;
    const amount = rawAmount === null || rawAmount === undefined || String(rawAmount).trim() === ''
      ? NaN
      : Number(rawAmount);
    const referenceCode = String(body?.referenceCode ?? body?.id ?? '').trim();

    const upperContent = content.toUpperCase();
    const match = upperContent.match(/\b(TL[A-Z0-9]{6,})\b/) || upperContent.match(/(TL[A-Z0-9]{6,})/);
    if (!match) {
      return { success: true, matched: false, message: 'No Talos order code found' };
    }

    const orderCode = match[1];
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      filter: { _id: orderCode },
      limit: 1,
    });
    const doc = res?.cursor?.firstBatch?.[0];
    if (!doc) {
      return { success: true, matched: false, orderCode, message: 'Order not found' };
    }
    if (doc.status === 'approved') {
      return { success: true, matched: true, alreadyApproved: true, orderCode };
    }
    if (doc.status === 'rejected') {
      return { success: true, matched: true, ignored: true, orderCode, reason: 'order rejected' };
    }

    if (referenceCode) {
      const refRes: any = await (this.prisma as any).$runCommandRaw({
        find: 'PaymentRequests',
        filter: { paymentRef: referenceCode, status: 'approved' },
        limit: 1,
      });
      const existingRefDoc = refRes?.cursor?.firstBatch?.[0];
      if (existingRefDoc && existingRefDoc.status === 'approved') {
        return {
          success: true,
          matched: true,
          alreadyApproved: true,
          orderCode: String(existingRefDoc._id || orderCode),
          referenceCode,
        };
      }
    }

    const expectedAmount = Math.round(Number(doc.amountVnd || 0));
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || expectedAmount <= 0 || amount !== expectedAmount) {
      throw new BadRequestException(`Payment amount mismatch for order ${orderCode}`);
    }

    await this.approvePaymentDoc(doc, {
      approvedBy: 'webhook',
      paymentRef: referenceCode || undefined,
    });

    return {
      success: true,
      matched: true,
      approved: true,
      alreadyApproved: false,
      orderCode,
      referenceCode: referenceCode || undefined,
    };
  }

  async rejectAdminPayment(role: string, requestId: string) {
    if (!isAdminRole(role)) {
      throw new ForbiddenException('Chỉ Admin mới có quyền.');
    }
    const cleanId = String(requestId || '').trim();
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      filter: { _id: cleanId },
      limit: 1,
    });
    const doc = res?.cursor?.firstBatch?.[0];
    if (!doc) throw new NotFoundException('Không tìm thấy đơn thanh toán.');
    if (doc.status === 'approved') {
      throw new ConflictException('Không thể từ chối đơn đã được duyệt.');
    }

    const nowIso = new Date().toISOString();
    const rejRes: any = await (this.prisma as any).$runCommandRaw({
      update: 'PaymentRequests',
      updates: [{
        q: { _id: doc._id, status: { $in: ['pending', 'awaiting_approval'] } },
        u: { $set: { status: 'rejected', resolvedAt: { $date: nowIso }, updatedAt: { $date: nowIso } } },
      }],
    });
    if (Number(rejRes?.nModified ?? rejRes?.n ?? 0) !== 1) {
      throw new ConflictException(`Đơn ${cleanId} đang được xử lý hoặc đã hoàn tất.`);
    }
    return { success: true, message: `Đã từ chối đơn ${cleanId}.` };
  }

  // ── Central AI Proxy (uses MongoDB SystemConfig.ai_config) ────────────────
  async aiChatProxy(
    userId: string,
    body: { appId?: string; messages: Array<{ role: string; content: string }>; model?: string; temperature?: number },
  ) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    const lic = this.formatLicenseStatus(user);
    if (!lic.canAccessApps) {
      throw new ForbiddenException('LICENSE_REQUIRED');
    }

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      throw new BadRequestException('messages must be a non-empty array');
    }

    const MAX_AI_TOTAL_CHARS = 60000;
    let totalChars = 0;
    for (const msg of body.messages) {
      if (typeof msg?.content !== 'string') {
        throw new BadRequestException('Each message content must be a string');
      }
      totalChars += msg.content.length;
      if (totalChars > MAX_AI_TOTAL_CHARS) {
        throw new BadRequestException(`Total prompt length exceeds ${MAX_AI_TOTAL_CHARS} characters`);
      }
    }

    const AI_TOTAL_DEADLINE_MS = 30000;
    const deadlineAt = Date.now() + AI_TOTAL_DEADLINE_MS;

    const aiCfg = await this.getSystemConfigDoc('ai_config');
    const appKey = body.appId && ['word', 'excel', 'ai', 'powerpoint'].includes(body.appId) ? body.appId : 'ai';
    const availableModels: string[] = Array.isArray(aiCfg?.availableModels) ? aiCfg.availableModels : [];
    const defaultModel = aiCfg?.models?.[appKey] || 'Qwen3:8b';
    const model =
      body.model && (availableModels.length === 0 || availableModels.includes(body.model))
        ? body.model
        : defaultModel;
    const rawTemp = typeof body.temperature === 'number' ? body.temperature : (aiCfg?.temperatures?.[appKey] ?? 0.7);
    const temperature = Math.max(0, Math.min(2, Number.isFinite(rawTemp) ? rawTemp : 0.7));
    const publicToken = aiCfg?.accessToken ? String(aiCfg.accessToken).trim() : '';

    // Try public URL first (with token), then fallback URL (WITHOUT leaking token)
    const candidates: Array<{ url: string; token: string }> = [];
    const pub = aiCfg?.publicOllamaUrl ? normalizeBaseUrl(String(aiCfg.publicOllamaUrl)) : '';
    const fb = aiCfg?.fallbackOllamaUrl ? normalizeBaseUrl(String(aiCfg.fallbackOllamaUrl)) : 'http://127.0.0.1:11434';
    if (pub) {
      const isSafeTokenTarget = /^https:\/\//i.test(pub) || /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(pub);
      candidates.push({ url: pub, token: isSafeTokenTarget ? publicToken : '' });
    }
    if (fb && fb !== pub) candidates.push({ url: fb, token: '' });

    let lastErr: any = null;
    for (const candidate of candidates) {
      if (Date.now() >= deadlineAt) {
        lastErr = new Error('AI request deadline exceeded');
        break;
      }
      const base = candidate.url;
      const isOpenAiCompat = /\/v1(?:beta\/openai)?$/i.test(base);
      const primaryEndpoint = isOpenAiCompat ? `${base}/chat/completions` : `${base}/api/chat`;
      const attempts = isOpenAiCompat
        ? [{ endpoint: primaryEndpoint, openAi: true }]
        : [
            { endpoint: primaryEndpoint, openAi: false },
            { endpoint: `${base}/v1/chat/completions`, openAi: true },
          ];

      for (const att of attempts) {
        const remainingMs = deadlineAt - Date.now();
        if (remainingMs <= 0) {
          lastErr = new Error('AI request deadline exceeded');
          break;
        }
        try {
          const payload = att.openAi
            ? { model, messages: body.messages, temperature, stream: false }
            : { model, messages: body.messages, stream: false, options: { temperature } };
          const res = await this.httpJson(att.endpoint, {
            method: 'POST',
            timeoutMs: Math.min(25000, remainingMs),
            headers: {
              'Content-Type': 'application/json',
              ...(candidate.token ? { Authorization: `Bearer ${candidate.token}` } : {}),
            },
            body: JSON.stringify(payload),
          });
          const reply = res?.choices?.[0]?.message?.content ?? res?.message?.content ?? res?.response;
          if (typeof reply === 'string') {
            return { model, reply };
          }
          lastErr = new Error('AI server returned empty/unsupported payload format');
        } catch (err: any) {
          lastErr = err;
          if (![404, 405, 500].includes(err?.statusCode)) break;
        }
      }
    }
    throw new ServiceUnavailableException(`Không thể kết nối AI server: ${lastErr?.message || 'offline'}`);
  }

  private resolveOtaFile(filename: 'ota-manifest.json' | 'talos-office-ota.zip'): string {
    const allowed = new Set(['ota-manifest.json', 'talos-office-ota.zip']);
    if (!allowed.has(filename) || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      throw new BadRequestException('Invalid OTA filename');
    }

    const candidates: string[] = [];
    if (process.env.OTA_DIR && process.env.OTA_DIR.trim()) {
      candidates.push(path.resolve(process.env.OTA_DIR.trim()));
    }
    candidates.push(
      path.resolve(process.cwd(), '..', '..', 'ota'),
      path.resolve(process.cwd(), 'ota'),
      path.resolve(__dirname, '..', '..', '..', '..', '..', 'ota'),
    );

    for (const dir of candidates) {
      const base = path.resolve(dir);
      const target = path.resolve(base, filename);
      if (!target.startsWith(base + path.sep)) {
        continue;
      }
      try {
        const realBase = fs.realpathSync(base);
        const realTarget = fs.realpathSync(target);
        if (!realTarget.startsWith(realBase + path.sep)) {
          continue;
        }
        if (fs.statSync(realTarget).isFile()) {
          return realTarget;
        }
      } catch {
        continue;
      }
    }

    throw new NotFoundException(`OTA file ${filename} not found`);
  }

  getOtaManifest() {
    const manifestPath = this.resolveOtaFile('ota-manifest.json');
    try {
      const raw = fs.readFileSync(manifestPath, 'utf-8');
      return JSON.parse(raw);
    } catch (err: any) {
      this.logger.error(`Failed reading OTA manifest: ${err?.message || err}`);
      throw new InternalServerErrorException('Failed to parse OTA manifest');
    }
  }

  getOtaBundleFile() {
    const filePath = this.resolveOtaFile('talos-office-ota.zip');
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      throw new NotFoundException('OTA file talos-office-ota.zip not found');
    }
    return {
      filePath,
      filename: 'talos-office-ota.zip',
      sizeBytes: stat.size,
    };
  }

  getMobileVersionInfo() {
    return {
      version: process.env.MOBILE_APP_VERSION || '1.1.0',
      minVersion: process.env.MOBILE_MIN_VERSION || '1.0.0',
      releasedAt: process.env.MOBILE_RELEASED_AT || DEFAULT_RELEASED_AT,
      downloadUrl: process.env.MOBILE_DOWNLOAD_URL || 'https://github.com/taductoi1596-stack/OfficeX/releases/latest',
      notes: 'Talos Office Android v1.1.0 — Nâng cấp AI Assistant thực tế, chia sẻ tài liệu & cộng tác, cập nhật hồ sơ, đăng nhập Google native và tự động xác nhận VietQR.',
    };
  }

  getLatestReleaseInfo(platformRaw: string) {
    const platform = String(platformRaw || '').trim().toLowerCase();
    const repoReleases = 'https://github.com/taductoi1596-stack/OfficeX/releases/latest';
    if (platform === 'android') {
      return { platform: 'android', ...this.getMobileVersionInfo() };
    }
    if (platform === 'win' || platform === 'windows') {
      let version = '1.2.15';
      let releasedAt = DEFAULT_RELEASED_AT;
      let notes = 'Talos Office Windows Desktop';
      try {
        const m = this.getOtaManifest();
        if (m?.version) version = String(m.version);
        if (m?.releasedAt) releasedAt = String(m.releasedAt);
        if (m?.notes) notes = String(m.notes);
      } catch {
        // fallback defaults
      }
      return {
        platform: 'win',
        version,
        releasedAt,
        downloadUrl: process.env.DESKTOP_WIN_DOWNLOAD_URL || repoReleases,
        otaManifestUrl: '/api/v1/ota/manifest',
        notes,
      };
    }
    if (platform === 'mac' || platform === 'macos' || platform === 'linux') {
      return {
        platform: platform === 'macos' ? 'mac' : platform,
        version: '1.2.15',
        available: false,
        downloadUrl: repoReleases,
        notes: 'Cấu hình build đã sẵn sàng trong electron-builder.yml (cần build trên CI/máy gốc).',
      };
    }
    throw new NotFoundException(`Unsupported platform: ${platform}`);
  }
}
