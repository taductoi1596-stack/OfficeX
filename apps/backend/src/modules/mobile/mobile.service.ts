import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import * as https from 'https';
import * as http from 'http';
import * as net from 'net';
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

export function buildVietQrUrl(amountVnd: number, addInfo: string): string {
  const params = new URLSearchParams({
    amount: String(Math.max(0, Math.round(amountVnd))),
    addInfo,
    accountName: VIETQR_BANK.accountName,
  });
  return `https://img.vietqr.io/image/${VIETQR_BANK.bankCode}-${VIETQR_BANK.accountNumber}-compact2.png?${params.toString()}`;
}

const MAX_DATE_MS = 8640000000000000;

@Injectable()
export class MobileService {
  private readonly logger = new Logger(MobileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private async issueTokens(user: any) {
    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.configService.get<string>('jwt.accessExpiry') || '15m',
      secret: this.configService.get<string>('jwt.secret') || 'secretKey',
    });
    const refreshToken = uuidv4();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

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
    const isAdmin = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';
    const status = String(user.licenseStatus || (isAdmin ? 'APPROVED' : 'UNLICENSED')).toLowerCase();
    const expiresMs = user.expiresAt instanceof Date
      ? user.expiresAt.getTime()
      : typeof user.expiresAt === 'number'
        ? user.expiresAt
        : isAdmin ? MAX_DATE_MS : 0;
    const isApproved = status === 'approved' || isAdmin;
    const isExpired = !isApproved || (!isAdmin && Date.now() >= expiresMs);
    const canAccessApps = isAdmin || (isApproved && !isExpired);
    const remainingMs = isAdmin ? MAX_DATE_MS : isApproved ? Math.max(0, expiresMs - Date.now()) : 0;
    const days = isAdmin ? 0 : Math.floor(remainingMs / 86400000);
    const planObj = user.planId && MOBILE_PLANS[user.planId]
      ? MOBILE_PLANS[user.planId]
      : { id: user.planId || 'none', name: isAdmin ? 'Gói VIP Quản trị viên' : 'Chưa mua bản quyền' };

    return {
      isLoggedIn: true,
      isAdmin,
      isUnlicensed: !isAdmin && status === 'unlicensed',
      isPendingApproval: !isAdmin && status === 'pending',
      isExpired,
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
        formatted: isAdmin
          ? 'Vô hạn (Admin VIP)'
          : !canAccessApps
            ? status === 'pending'
              ? 'Đang chờ duyệt'
              : status === 'unlicensed'
                ? 'Chưa có bản quyền'
                : 'Đã hết hạn'
            : `${days} ngày còn lại`,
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

  private httpJson(urlStr: string, opts: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string }): Promise<any> {
    return new Promise((resolve, reject) => {
      const u = new URL(urlStr);
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.request(
        {
          hostname: u.hostname,
          port: u.port || (u.protocol === 'https:' ? 443 : 80),
          path: `${u.pathname}${u.search}`,
          method: opts.method,
          headers: opts.headers || {},
          timeout: 25000,
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf-8');
          res.on('data', (c) => { raw += c; });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(raw || '{}');
              if ((res.statusCode || 500) >= 400) {
                reject(new Error(parsed?.error_description || parsed?.error?.message || parsed?.error || `HTTP ${res.statusCode}`));
              } else {
                resolve(parsed);
              }
            } catch {
              reject(new Error(`Invalid JSON response (HTTP ${res.statusCode})`));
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

  private async sendSmtpEmail(to: string, subject: string, html: string, text: string): Promise<boolean> {
    const dbCfg = await this.getSystemConfigDoc('smtp_config');
    const host = process.env.SMTP_HOST || dbCfg?.host;
    const user = process.env.SMTP_USER || dbCfg?.user;
    const pass = process.env.SMTP_PASS || dbCfg?.pass;
    const port = Number(process.env.SMTP_PORT || dbCfg?.port || 465);
    const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : (dbCfg?.secure ?? port === 465);
    const from = process.env.SMTP_FROM || dbCfg?.from || `Talos Office <${user}>`;
    if (!host || !user || !pass) return false;

    const extractAddr = (s: string) => (s.match(/<([^>]+)>/)?.[1] || s).trim();
    const encWord = (s: string) => `=?UTF-8?B?${Buffer.from(s, 'utf-8').toString('base64')}?=`;
    const encFrom = (s: string) => {
      const m = s.match(/^(.*)<([^>]+)>$/);
      if (!m) return s.trim();
      return `${encWord(m[1].trim().replace(/^"|"$/g, ''))} <${m[2].trim()}>`;
    };
    const b64Wrap = (s: string) => (Buffer.from(s, 'utf-8').toString('base64').match(/.{1,76}/g) || []).join('\r\n');
    const boundary = `----=_TalosMob_${Date.now()}`;
    const mime = [
      `From: ${encFrom(from)}`,
      `To: <${to}>`,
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

    const socket: net.Socket | tls.TLSSocket = secure
      ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
      : net.connect({ host, port });

    await new Promise<void>((res, rej) => {
      socket.once(secure ? 'secureConnect' : 'connect', () => res());
      socket.once('error', rej);
      socket.setTimeout(15000, () => socket.destroy(new Error('SMTP timeout')));
    });

    let buf = '';
    let lines: string[] = [];
    const waiters: Array<{ res: (v: { code: number; text: string }) => void; rej: (e: Error) => void }> = [];
    socket.on('data', (chunk) => {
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
    });
    socket.on('error', (e) => { while (waiters.length) waiters.shift()?.rej(e); });

    const wait = () => new Promise<{ code: number; text: string }>((res, rej) => waiters.push({ res, rej }));
    const cmd = async (line: string, codes: number[]) => {
      socket.write(`${line}\r\n`);
      const r = await wait();
      if (!codes.includes(r.code)) throw new Error(`SMTP ${r.code}: ${r.text}`);
      return r;
    };

    try {
      const g = await wait();
      if (g.code !== 220) throw new Error(`SMTP greeting ${g.code}`);
      await cmd('EHLO talos-office.local', [250]);
      await cmd('AUTH LOGIN', [334]);
      await cmd(Buffer.from(user).toString('base64'), [334]);
      await cmd(Buffer.from(pass).toString('base64'), [235]);
      await cmd(`MAIL FROM:<${extractAddr(from)}>`, [250]);
      await cmd(`RCPT TO:<${to}>`, [250, 251]);
      await cmd('DATA', [354]);
      socket.write(`${mime}\r\n.\r\n`);
      const dr = await wait();
      if (dr.code !== 250) throw new Error(`SMTP DATA ${dr.code}`);
      try { await cmd('QUIT', [221]); } catch {}
      return true;
    } finally {
      try { socket.end(); } catch {}
    }
  }

  // ── Google Sign-In Verification (Android / Desktop ID Token) ───────────────
  async loginWithGoogleIdToken(idToken: string) {
    if (!idToken || typeof idToken !== 'string') {
      throw new BadRequestException('idToken is required');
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
    const allowedPrefixes = [
      process.env.GOOGLE_ANDROID_CLIENT_ID,
      process.env.GOOGLE_CLIENT_ID,
    ].filter(Boolean) as string[];

    if (!email || !googleId || String(tokenInfo?.email_verified) !== 'true') {
      throw new UnauthorizedException('Google account email is not verified');
    }
    if (allowedPrefixes.length > 0 && !allowedPrefixes.includes(aud) && !aud.startsWith('27218421232-')) {
      throw new UnauthorizedException('Google token audience mismatch');
    }

    let user = await this.prisma.user.findUnique({ where: { email } });
    const now = new Date();
    if (user) {
      if (!user.isActive || user.licenseStatus === 'BLOCKED') {
        throw new ForbiddenException('Tài khoản đã bị khóa.');
      }
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          avatarUrl: tokenInfo.picture || user.avatarUrl,
          displayName: user.displayName || tokenInfo.name || email.split('@')[0],
          lastLoginAt: now,
        },
      });
    } else {
      user = await this.prisma.user.create({
        data: {
          email,
          passwordHash: '',
          displayName: tokenInfo.name || email.split('@')[0],
          avatarUrl: tokenInfo.picture || null,
          role: 'USER',
          isActive: true,
          licenseStatus: 'UNLICENSED',
          planId: 'none',
          expiresAt: new Date(0),
          lastLoginAt: now,
        },
      });
    }

    const tokens = await this.issueTokens(user);
    return {
      ...tokens,
      licenseStatus: this.formatLicenseStatus(user),
    };
  }

  // ── Password Reset (6-digit SHA-256 code via Gmail SMTP) ───────────────────
  async requestPasswordReset(email: string) {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      throw new BadRequestException('Vui lòng nhập email hợp lệ.');
    }
    const generic = {
      success: true,
      message: 'Nếu email tồn tại, mã xác nhận 6 số đã được gửi tới hộp thư (hiệu lực 15 phút).',
    };
    const user = await this.prisma.user.findUnique({ where: { email: clean } });
    if (!user) return generic;

    const code = String(crypto.randomInt(100000, 1000000));
    const resetCodeHash = crypto.createHash('sha256').update(code).digest('hex');
    const resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await (this.prisma as any).$runCommandRaw({
      update: 'User',
      updates: [{
        q: { _id: user.id },
        u: { $set: { resetCodeHash, resetCodeExpiresAt: { $date: resetCodeExpiresAt.toISOString() }, updatedAt: { $date: new Date().toISOString() } } },
      }],
    });

    await this.sendSmtpEmail(
      clean,
      `[Talos Office] Mã xác nhận đặt lại mật khẩu: ${code}`,
      `<div style="font-family:Arial,sans-serif;padding:20px"><h2>Talos Office</h2><p>Mã xác nhận 6 số đặt lại mật khẩu của bạn là:</p><div style="font-size:28px;font-weight:800;letter-spacing:8px;color:#2563eb;padding:12px 0">${code}</div><p>Mã có hiệu lực trong 15 phút.</p></div>`,
      `Ma xac nhan dat lai mat khau Talos Office: ${code} (hieu luc 15 phut).`,
    );
    return generic;
  }

  async resetPasswordWithCode(email: string, code: string, newPassword: string) {
    const clean = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').trim();
    if (!clean || !/^\d{6}$/.test(cleanCode) || !newPassword || newPassword.length < 6) {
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
    const expRaw = rawUser.resetCodeExpiresAt;
    const expMs = typeof expRaw === 'object' && expRaw.$date ? Date.parse(expRaw.$date) : new Date(expRaw).getTime();
    if (!Number.isFinite(expMs) || expMs < Date.now()) {
      throw new BadRequestException('Mã xác nhận đã hết hạn.');
    }
    const expected = Buffer.from(String(rawUser.resetCodeHash), 'hex');
    const actual = Buffer.from(crypto.createHash('sha256').update(cleanCode).digest('hex'), 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      throw new BadRequestException('Mã xác nhận không chính xác.');
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await (this.prisma as any).$runCommandRaw({
      update: 'User',
      updates: [{
        q: { _id: rawUser._id },
        u: {
          $set: { passwordHash, updatedAt: { $date: new Date().toISOString() } },
          $unset: { resetCodeHash: '', resetCodeExpiresAt: '', resetRequestedAt: '' },
        },
      }],
    });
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
    const plan = MOBILE_PLANS[planId];
    if (!plan) throw new BadRequestException('Gói bản quyền không hợp lệ.');

    const id = `TL${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const qrUrl = buildVietQrUrl(plan.amountVnd, id);
    const doc = {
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

    await (this.prisma as any).$runCommandRaw({
      insert: 'PaymentRequests',
      documents: [doc],
    });

    return {
      success: true,
      request: { ...doc, id, createdAt: Date.now(), updatedAt: Date.now() },
    };
  }

  async confirmPaymentSent(userId: string, requestId: string) {
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      filter: { _id: String(requestId || '').trim() },
      limit: 1,
    });
    const doc = res?.cursor?.firstBatch?.[0];
    if (!doc || doc.userId !== userId) {
      throw new NotFoundException('Không tìm thấy đơn thanh toán.');
    }
    const nowIso = new Date().toISOString();
    await (this.prisma as any).$runCommandRaw({
      update: 'PaymentRequests',
      updates: [{
        q: { _id: doc._id },
        u: { $set: { status: 'awaiting_approval', confirmedSentAt: { $date: nowIso }, updatedAt: { $date: nowIso } } },
      }],
    });

    try {
      const adminEmail = process.env.ADMIN_NOTIFY_EMAIL || process.env.SMTP_USER || 'taductoi1596@gmail.com';
      await this.sendSmtpEmail(
        adminEmail,
        `[Talos Office] Yêu cầu duyệt thanh toán ${doc.transferContent}`,
        `<div style="font-family:Arial,sans-serif;padding:20px"><h3>Đơn thanh toán mới (Mobile Android)</h3><p><b>Mã đơn:</b> ${doc._id}</p><p><b>Tài khoản:</b> ${doc.fullName} (${doc.email})</p><p><b>Gói:</b> ${doc.planName}</p><p><b>Số tiền:</b> ${Number(doc.amountVnd).toLocaleString('vi-VN')} VNĐ</p><p>Mở Talos Office Desktop → Quản trị & Duyệt → Đơn thanh toán để kích hoạt.</p></div>`,
        `Don thanh toan ${doc._id} - ${doc.email} - ${doc.planName} - ${doc.amountVnd} VND`,
      );
    } catch (err: any) {
      this.logger.warn(`Admin payment email failed: ${err?.message || err}`);
    }

    return {
      success: true,
      message: `Đã gửi yêu cầu xác nhận đơn ${doc._id} tới Admin.`,
      request: { ...doc, id: doc._id, status: 'awaiting_approval' },
    };
  }

  async listAdminPayments(role: string) {
    if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Chỉ Admin mới có quyền.');
    }
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      sort: { createdAt: -1 },
      limit: 200,
    });
    return (res?.cursor?.firstBatch || []).map((d: any) => ({ ...d, id: d._id }));
  }

  async approveAdminPayment(role: string, requestId: string) {
    if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Chỉ Admin mới có quyền.');
    }
    const res: any = await (this.prisma as any).$runCommandRaw({
      find: 'PaymentRequests',
      filter: { _id: String(requestId || '').trim() },
      limit: 1,
    });
    const doc = res?.cursor?.firstBatch?.[0];
    if (!doc) throw new NotFoundException('Không tìm thấy đơn thanh toán.');
    const plan = MOBILE_PLANS[doc.planId];
    if (!plan) throw new BadRequestException('Gói không hợp lệ.');
    const target = await this.prisma.user.findUnique({ where: { id: doc.userId } });
    if (!target) throw new NotFoundException('Không tìm thấy user.');

    const baseMs = Math.max(target.expiresAt?.getTime() || 0, Date.now());
    const nextExp = new Date(Math.min(baseMs + plan.durationMs, MAX_DATE_MS));
    const isAdmin = target.role === 'ADMIN' || target.role === 'SUPER_ADMIN';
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
    const nowIso = new Date().toISOString();
    await (this.prisma as any).$runCommandRaw({
      update: 'PaymentRequests',
      updates: [{
        q: { _id: doc._id },
        u: { $set: { status: 'approved', resolvedAt: { $date: nowIso }, updatedAt: { $date: nowIso } } },
      }],
    });
    return { success: true, message: `Đã duyệt đơn ${doc._id} cho ${doc.email}.` };
  }

  async rejectAdminPayment(role: string, requestId: string) {
    if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Chỉ Admin mới có quyền.');
    }
    const nowIso = new Date().toISOString();
    await (this.prisma as any).$runCommandRaw({
      update: 'PaymentRequests',
      updates: [{
        q: { _id: String(requestId || '').trim() },
        u: { $set: { status: 'rejected', resolvedAt: { $date: nowIso }, updatedAt: { $date: nowIso } } },
      }],
    });
    return { success: true, message: `Đã từ chối đơn ${requestId}.` };
  }

  // ── Central AI Proxy (uses MongoDB SystemConfig.ai_config) ────────────────
  async aiChatProxy(userId: string, body: { appId?: string; messages: Array<{ role: string; content: string }>; model?: string; temperature?: number }) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    const lic = this.formatLicenseStatus(user);
    if (!lic.canAccessApps) {
      throw new ForbiddenException('LICENSE_REQUIRED');
    }

    const aiCfg = await this.getSystemConfigDoc('ai_config');
    const appKey = body.appId && ['word', 'excel', 'ai', 'powerpoint'].includes(body.appId) ? body.appId : 'ai';
    const model = body.model || aiCfg?.models?.[appKey] || 'Qwen3:8b';
    const temperature = typeof body.temperature === 'number' ? body.temperature : (aiCfg?.temperatures?.[appKey] ?? 0.7);
    const token = aiCfg?.accessToken ? String(aiCfg.accessToken).trim() : '';
    const urls = [aiCfg?.fallbackOllamaUrl || 'http://127.0.0.1:11434', aiCfg?.publicOllamaUrl].filter(Boolean) as string[];

    let lastErr: any = null;
    for (const rawBase of urls) {
      const base = rawBase.replace(/\/+$/, '');
      const isOpenAiCompat = /\/v1$/i.test(base);
      const endpoint = isOpenAiCompat ? `${base}/chat/completions` : `${base}/api/chat`;
      try {
        const payload = isOpenAiCompat
          ? { model, messages: body.messages, temperature, stream: false }
          : { model, messages: body.messages, stream: false, options: { temperature } };
        const res = await this.httpJson(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        const reply = res?.choices?.[0]?.message?.content ?? res?.message?.content ?? res?.response ?? '';
        if (typeof reply === 'string' && reply) {
          return { model, reply };
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw new ServiceUnavailableException(`Không thể kết nối AI server: ${lastErr?.message || 'offline'}`);
  }

  getMobileVersionInfo() {
    return {
      version: '1.0.0',
      minVersion: '1.0.0',
      releasedAt: new Date().toISOString(),
      downloadUrl: 'https://github.com/taductoi1596-stack/OfficeX/releases/latest',
      notes: 'Talos Office Android v1.0.0 — Word, Excel, PowerPoint, 36 mẫu Việt hóa, Talos AI, Google OAuth & VietQR VPBank.',
    };
  }
}
