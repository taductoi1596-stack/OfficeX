import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';
import { Collection, Document, MongoClient } from 'mongodb';
import { WindowsAppInstallerService, WORKPLACE_APPS } from './WindowsAppInstallerService';
import {
  SUBSCRIPTION_PLANS,
  VIETQR_BANK_CONFIG,
  buildVietQrUrl,
  DeviceTrialRecord,
  LicenseStatusResult,
  PaymentRequestRecord,
  PaymentRequestStatus,
  UserAccount,
  UserAccountStatus,
} from './LicenseService';
import { readSmtpConfigFromEnv, sendPasswordResetEmail, sendPaymentRequestAdminEmail, SmtpConfig } from './SmtpMailer';
import { GoogleOAuthConfig, GoogleUserProfile, readGoogleOAuthConfigFromEnv } from './GoogleOAuthService';

interface MongoPaymentRequestDoc extends Document {
  _id: string;
  userId: string;
  email: string;
  fullName: string;
  planId: '1m' | '3m' | '6m' | '1y';
  planName: string;
  amountVnd: number;
  transferContent: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  qrUrl: string;
  status: PaymentRequestStatus;
  createdAt: Date | number;
  updatedAt: Date | number;
  confirmedSentAt?: Date | number;
  resolvedAt?: Date | number;
}

interface MongoUserDocument extends Document {
  _id: string;
  email: string;
  passwordHash: string;
  displayName?: string;
  role?: string;
  isActive?: boolean;
  licenseStatus?: string;
  planId?: string;
  createdAt?: Date | number;
  approvedAt?: Date | number;
  expiresAt?: Date | number;
  licenseKey?: string;
  issuedBy?: string;
  registeredDeviceFingerprint?: string;
  registeredIp?: string;
  lastAutoUninstallAt?: Date | number;
  resetCodeHash?: string;
  resetCodeExpiresAt?: Date | number;
  resetRequestedAt?: Date | number;
  resetAttempts?: number;
  authProvider?: 'local' | 'google';
  googleId?: string;
  avatarUrl?: string;
}

let userCollectionPromise: Promise<Collection<MongoUserDocument>> | undefined;
let mongoClient: MongoClient | undefined;

function getDatabaseName(uri: string): string {
  return decodeURIComponent(new URL(uri).pathname.replace(/^\/+/, '')) || 'officex_db';
}

function getUserCollection(): Promise<Collection<MongoUserDocument>> {
  if (!userCollectionPromise) {
    const uri = process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017/officex_db?replicaSet=rs0';
    mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    userCollectionPromise = mongoClient.connect()
      .then((client) => client.db(getDatabaseName(uri)).collection<MongoUserDocument>('User'))
      .catch((error) => {
        userCollectionPromise = undefined;
        mongoClient = undefined;
        throw error;
      });
  }
  return userCollectionPromise;
}

function toEpoch(value: any, fallback = 0): number {
  if (!value) return fallback;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'object' && value.$date) {
    const ms = Date.parse(String(value.$date));
    return Number.isFinite(ms) ? ms : fallback;
  }
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : fallback;
}

function publicUser(user: UserAccount): Omit<UserAccount, 'passwordHash'> {
  const { passwordHash: _passwordHash, ...result } = user;
  return result;
}

export class MongoLicenseService {
  private readonly legacyLicenseFilePath: string;
  private readonly sessionFilePath: string;
  private readonly sessionCacheFilePath: string;
  private readonly deviceTrialsFilePath: string;
  private cachedRegistryTrialMarker?: boolean;

  constructor(_workspaceRoot?: string) {
    const configDir = path.join(os.homedir(), 'AppData', 'Roaming', 'OfficeX');
    if (!fs.existsSync(configDir)) fs.mkdirSync(configDir, { recursive: true });
    this.legacyLicenseFilePath = path.join(configDir, 'user_license.json');
    this.sessionFilePath = path.join(configDir, 'user_session.json');
    this.sessionCacheFilePath = path.join(configDir, 'user_profile_cache.json');
    this.deviceTrialsFilePath = path.join(configDir, 'device_trials.json');
    this.removeLegacyAccountFile();
  }

  private removeLegacyAccountFile(): void {
    if (!fs.existsSync(this.legacyLicenseFilePath)) return;
    try {
      fs.unlinkSync(this.legacyLicenseFilePath);
    } catch {
      try {
        fs.writeFileSync(this.legacyLicenseFilePath, JSON.stringify({ currentUser: null, users: [] }), 'utf-8');
      } catch (error) {
        console.error('[LicenseService] Could not clear legacy account file:', error);
      }
    }
  }

  private readCurrentUserId(): string | null {
    try {
      const session = JSON.parse(fs.readFileSync(this.sessionFilePath, 'utf-8'));
      return typeof session.userId === 'string' ? session.userId : null;
    } catch {
      return null;
    }
  }

  private writeCurrentUserId(userId: string | null): void {
    if (!userId) {
      try { fs.unlinkSync(this.sessionFilePath); } catch {}
      try { fs.unlinkSync(this.sessionCacheFilePath); } catch {}
      return;
    }
    fs.writeFileSync(this.sessionFilePath, JSON.stringify({ userId }), 'utf-8');
  }

  private writeCachedUser(user: UserAccount): void {
    try {
      const { passwordHash: _ignored, ...safeUser } = user;
      fs.writeFileSync(this.sessionCacheFilePath, JSON.stringify(safeUser), 'utf-8');
    } catch {}
  }

  private readCachedUserForSession(userId: string): UserAccount | null {
    try {
      if (!fs.existsSync(this.sessionCacheFilePath)) return null;
      const cached = JSON.parse(fs.readFileSync(this.sessionCacheFilePath, 'utf-8'));
      if (cached && cached.id === userId) {
        return { ...cached, passwordHash: '' } as UserAccount;
      }
    } catch {}
    return null;
  }

  private toAccount(document: MongoUserDocument): UserAccount {
    const isAdmin = document.role === 'ADMIN' || document.role === 'SUPER_ADMIN' || document.role === 'admin';
    const status = (document.licenseStatus?.toLowerCase() as UserAccountStatus | undefined)
      || (document.isActive === false ? 'blocked' : isAdmin ? 'approved' : 'pending');
    const expiresAt = toEpoch(document.expiresAt, isAdmin ? Number.MAX_SAFE_INTEGER : 0);
    const createdAt = toEpoch(document.createdAt, Date.now());

    return {
      id: document._id,
      email: document.email,
      fullName: document.displayName || document.email,
      passwordHash: document.passwordHash,
      role: isAdmin ? 'admin' : 'user',
      status,
      planId: (document.planId as UserAccount['planId']) || (isAdmin ? '1y' : status === 'unlicensed' ? 'none' : 'trial_3d'),
      registeredAt: createdAt,
      approvedAt: toEpoch(document.approvedAt) || undefined,
      expiresAt,
      licenseKey: document.licenseKey,
      issuedBy: document.issuedBy || 'OfficeX',
      authProvider: document.authProvider || (document.googleId ? 'google' : 'local'),
      googleId: document.googleId,
      avatarUrl: document.avatarUrl,
      registeredDeviceFingerprint: document.registeredDeviceFingerprint,
      registeredIp: document.registeredIp,
      lastAutoUninstallAt: toEpoch(document.lastAutoUninstallAt) || undefined,
    };
  }

  private async getCurrentUser(): Promise<UserAccount | null> {
    const userId = this.readCurrentUserId();
    if (!userId) return null;
    try {
      const users = await getUserCollection();
      const document = await users.findOne({ _id: userId });
      if (!document) {
        this.writeCurrentUserId(null);
        return null;
      }
      const account = this.toAccount(document);
      this.writeCachedUser(account);
      return account;
    } catch (err) {
      console.warn('[LicenseService] MongoDB unreachable, using cached offline profile:', (err as any)?.message || err);
      return this.readCachedUserForSession(userId);
    }
  }

  private async isCurrentUserAdmin(): Promise<boolean> {
    return (await this.getCurrentUser())?.role === 'admin';
  }

  public getDeviceFingerprintInfo(): {
    deviceId: string;
    hostname: string;
    primaryIp: string;
    allIps: string[];
    macs: string[];
  } {
    const hostname = os.hostname();
    const interfaces = os.networkInterfaces();
    const allIps: string[] = [];
    const macs: string[] = [];

    for (const name of Object.keys(interfaces)) {
      for (const iface of interfaces[name] || []) {
        if (!iface.internal && iface.family === 'IPv4') allIps.push(iface.address);
        if (iface.mac && iface.mac !== '00:00:00:00:00:00') macs.push(iface.mac);
      }
    }

    const primaryIp = allIps[0] || '127.0.0.1';
    const cpuModel = os.cpus()[0]?.model || '';
    const raw = `${hostname}|${os.platform()}|${os.arch()}|${cpuModel}|${macs.sort().join(',')}`;
    const deviceId = `WP-${crypto.createHash('sha256').update(raw).digest('hex').substring(0, 16).toUpperCase()}`;
    return { deviceId, hostname, primaryIp, allIps, macs };
  }

  private readDeviceTrials(): DeviceTrialRecord[] {
    try {
      return JSON.parse(fs.readFileSync(this.deviceTrialsFilePath, 'utf-8'));
    } catch {
      return [];
    }
  }

  private writeDeviceTrials(trials: DeviceTrialRecord[]): void {
    try {
      fs.writeFileSync(this.deviceTrialsFilePath, JSON.stringify(trials, null, 2), 'utf-8');
    } catch (error) {
      console.error('[LicenseService] Failed to write device trial data:', error);
    }
  }

  private checkRegistryTrialMarker(): boolean {
    if (this.cachedRegistryTrialMarker !== undefined) {
      return this.cachedRegistryTrialMarker;
    }
    try {
      const { execSync } = require('child_process');
      const output = execSync('reg query "HKCU\\Software\\WorkplaceSuite" /v TrialClaimed', { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
      const found = output.includes('TrialClaimed');
      this.cachedRegistryTrialMarker = found;
      return found;
    } catch {
      this.cachedRegistryTrialMarker = false;
      return false;
    }
  }

  private writeRegistryTrialMarker(email: string, date: number): void {
    this.cachedRegistryTrialMarker = true;
    try {
      const { execFileSync } = require('child_process');
      execFileSync(
        'reg',
        ['add', 'HKCU\\Software\\WorkplaceSuite', '/v', 'TrialClaimed', '/t', 'REG_SZ', '/d', `${email}|${date}`, '/f'],
        { stdio: 'ignore' },
      );
    } catch {}
  }

  public isDeviceEligibleForTrial(): { eligible: boolean; record?: DeviceTrialRecord; reason?: string } {
    const info = this.getDeviceFingerprintInfo();
    const match = this.readDeviceTrials().find((trial) => {
      if (trial.deviceId === info.deviceId || trial.hostname.toLowerCase() === info.hostname.toLowerCase()) return true;
      if (trial.ips.some((ip) => info.allIps.includes(ip) && ip !== '127.0.0.1')) return true;
      return trial.macs.some((mac) => info.macs.includes(mac));
    });

    if (match) {
      const date = new Date(match.claimedAt).toLocaleDateString('vi-VN');
      return {
        eligible: false,
        record: match,
        reason: `Máy tính (${info.hostname} - IP: ${info.primaryIp}) đã dùng thử vào ngày ${date} cho tài khoản ${match.userEmail}.`,
      };
    }
    if (this.checkRegistryTrialMarker()) {
      return { eligible: false, reason: `Máy tính này (${info.hostname}) đã ghi nhận lượt dùng thử trước đó.` };
    }
    return { eligible: true };
  }

  private recordDeviceTrialClaim(email: string, expiresAt: number): void {
    const info = this.getDeviceFingerprintInfo();
    const trials = this.readDeviceTrials();
    trials.push({
      deviceId: info.deviceId,
      hostname: info.hostname,
      ips: info.allIps,
      macs: info.macs,
      userEmail: email,
      claimedAt: Date.now(),
      expiresAt,
    });
    this.writeDeviceTrials(trials);
    this.writeRegistryTrialMarker(email, Date.now());
  }

  public async getStatus(): Promise<LicenseStatusResult> {
    const deviceInfo = this.getDeviceFingerprintInfo();
    const eligibility = this.isDeviceEligibleForTrial();
    const currentUser = await this.getCurrentUser();
    if (!currentUser) {
      return {
        isLoggedIn: false,
        user: null,
        isAdmin: false,
        isPendingApproval: false,
        isUnlicensed: false,
        requiresPurchase: false,
        canAccessApps: false,
        isExpired: true,
        isTrial: false,
        timeRemaining: { totalMs: 0, days: 0, hours: 0, minutes: 0, seconds: 0, formatted: 'Chưa đăng nhập' },
        deviceInfo: { hostname: deviceInfo.hostname, primaryIp: deviceInfo.primaryIp, deviceId: deviceInfo.deviceId, isTrialClaimedOnDevice: !eligibility.eligible },
        installedAppsCount: 0,
      };
    }

    const isAdmin = currentUser.role === 'admin';
    const isPendingApproval = currentUser.status === 'pending';
    const isUnlicensed = !isAdmin && currentUser.status === 'unlicensed';
    const isApproved = currentUser.status === 'approved' || isAdmin;
    const isExpired = !isApproved || (!isAdmin && Date.now() >= currentUser.expiresAt);
    const canAccessApps = isAdmin || (isApproved && !isExpired);
    const requiresPurchase = !canAccessApps;
    const isTrial = currentUser.planId === 'trial_3d';
    const remainingMs = isAdmin ? Number.MAX_SAFE_INTEGER : isApproved ? Math.max(0, currentUser.expiresAt - Date.now()) : 0;
    const days = isAdmin ? 0 : Math.floor(remainingMs / 86400000);
    const hours = Math.floor((remainingMs % 86400000) / 3600000);
    const minutes = Math.floor((remainingMs % 3600000) / 60000);
    const seconds = Math.floor((remainingMs % 60000) / 1000);
    const formatted = isUnlicensed ? 'Chưa có bản quyền'
      : isPendingApproval ? 'Đang chờ Admin duyệt'
        : currentUser.status === 'blocked' ? 'Tài khoản bị khóa'
          : currentUser.status === 'rejected' ? 'Đã bị từ chối'
            : isExpired ? 'Đã hết hạn'
              : isAdmin ? 'Vô hạn (Admin VIP)'
                : days > 0 ? `${days} ngày ${hours} giờ còn lại`
                  : hours > 0 ? `${hours} giờ ${minutes} phút còn lại`
                    : `${minutes} phút ${seconds} giây còn lại`;
    const plan = currentUser.planId === 'none'
      ? { id: 'none', name: 'Chưa mua bản quyền' }
      : (SUBSCRIPTION_PLANS[currentUser.planId] || { id: 'none', name: 'Chưa mua bản quyền' });
    const licenseKey = currentUser.licenseKey || `WPS-2026-${crypto.createHash('sha256').update(currentUser.id + currentUser.email).digest('hex').substring(0, 16).toUpperCase()}`;

    return {
      isLoggedIn: true,
      user: {
        id: currentUser.id,
        email: currentUser.email,
        fullName: currentUser.fullName,
        role: currentUser.role,
        status: currentUser.status,
        planId: currentUser.planId,
        planName: plan.name,
        registeredAt: currentUser.registeredAt,
        registeredAtFormatted: new Date(currentUser.registeredAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
        approvedAt: currentUser.approvedAt,
        expiresAt: currentUser.expiresAt,
        expiresAtFormatted: isAdmin
          ? 'Vô Hạn (VIP Vĩnh Viễn)'
          : isUnlicensed || currentUser.expiresAt <= 0
            ? 'Chưa kích hoạt'
            : new Date(currentUser.expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
        licenseKey,
        issuedBy: currentUser.issuedBy || 'OfficeX',
        authProvider: currentUser.authProvider || 'local',
        avatarUrl: currentUser.avatarUrl,
      },
      isAdmin,
      isPendingApproval,
      isUnlicensed,
      requiresPurchase,
      canAccessApps,
      isExpired,
      isTrial,
      timeRemaining: { totalMs: remainingMs, days, hours, minutes, seconds, formatted },
      deviceInfo: { hostname: deviceInfo.hostname, primaryIp: deviceInfo.primaryIp, deviceId: deviceInfo.deviceId, isTrialClaimedOnDevice: !eligibility.eligible },
      installedAppsCount: 0,
    };
  }

  public async register(payload: { email: string; fullName: string; password?: string; planId: UserAccount['planId'] }): Promise<{ success: boolean; message: string; code?: string; user?: Omit<UserAccount, 'passwordHash'>; pendingApproval?: boolean }> {
    const email = payload.email?.trim().toLowerCase();
    const fullName = payload.fullName?.trim();
    const password = payload.password || '';
    if (!email || !fullName || password.length < 6) {
      return { success: false, message: 'Vui lòng nhập họ tên, email và mật khẩu ít nhất 6 ký tự.' };
    }

    const plan = SUBSCRIPTION_PLANS[payload.planId] || SUBSCRIPTION_PLANS.trial_3d;
    if (plan.id === 'trial_3d') {
      const eligibility = this.isDeviceEligibleForTrial();
      if (!eligibility.eligible) return { success: false, code: 'TRIAL_ALREADY_USED', message: eligibility.reason || 'Thiết bị này đã dùng thử.' };
    }

    const users = await getUserCollection();
    if (await users.findOne({ email })) return { success: false, message: 'Email đã được đăng ký.' };

    const now = Date.now();
    const expiresAt = now + plan.durationMs;
    const document: MongoUserDocument = {
      _id: crypto.randomUUID(),
      email,
      passwordHash: await bcrypt.hash(password, 12),
      displayName: fullName,
      role: 'USER',
      isActive: true,
      licenseStatus: 'PENDING',
      planId: plan.id,
      createdAt: new Date(now),
      updatedAt: new Date(now),
      expiresAt: new Date(expiresAt),
      licenseKey: `WPS-2026-${crypto.randomBytes(8).toString('hex').toUpperCase()}`,
      issuedBy: 'OfficeX',
      registeredDeviceFingerprint: this.getDeviceFingerprintInfo().deviceId,
      registeredIp: this.getDeviceFingerprintInfo().primaryIp,
    };

    try {
      await users.insertOne(document);
    } catch (error: any) {
      if (error?.code === 11000) return { success: false, message: 'Email đã được đăng ký.' };
      throw error;
    }
    if (plan.id === 'trial_3d') this.recordDeviceTrialClaim(email, expiresAt);
    return {
      success: true,
      pendingApproval: true,
      message: `Đăng ký thành công! Tài khoản ${email} đang chờ quản trị viên phê duyệt.`,
      user: publicUser(this.toAccount(document)),
    };
  }

  public async login(email: string, password: string): Promise<{ success: boolean; message: string; user?: Omit<UserAccount, 'passwordHash'>; pendingApproval?: boolean }> {
    const trimmedEmail = email?.trim().toLowerCase();
    if (!trimmedEmail || !password) return { success: false, message: 'Vui lòng nhập email và mật khẩu.' };
    const users = await getUserCollection();
    const document = await users.findOne({ email: trimmedEmail });
    if (!document || !(await bcrypt.compare(password, document.passwordHash))) {
      return { success: false, message: 'Email hoặc mật khẩu không chính xác.' };
    }

    const user = this.toAccount(document);
    if (user.status === 'pending') return { success: false, pendingApproval: true, message: `Tài khoản ${user.email} đang chờ quản trị viên phê duyệt.` };
    if (user.status === 'blocked') return { success: false, message: `Tài khoản ${user.email} đã bị khóa.` };
    if (user.status === 'rejected') return { success: false, message: `Tài khoản ${user.email} đã bị từ chối.` };

    this.writeCurrentUserId(user.id);
    this.writeCachedUser(user);
    await users.updateOne({ _id: user.id }, { $set: { lastLoginAt: new Date(), updatedAt: new Date() } });
    return { success: true, message: `Đăng nhập thành công. Chào mừng ${user.fullName}.`, user: publicUser(user) };
  }

  private async resolveSmtpConfig(): Promise<SmtpConfig | null> {
    const fromEnv = readSmtpConfigFromEnv();
    if (fromEnv) return fromEnv;
    try {
      const users = await getUserCollection();
      const sysCol = users.db.collection<{ _id: string; config?: Partial<SmtpConfig> }>('SystemConfig');
      const doc = await sysCol.findOne({ _id: 'smtp_config' });
      const c = doc?.config;
      if (c && c.host && c.user && c.pass) {
        return {
          host: String(c.host).trim(),
          port: Number(c.port) || 465,
          secure: typeof c.secure === 'boolean' ? c.secure : (Number(c.port) || 465) === 465,
          user: String(c.user).trim(),
          pass: String(c.pass).trim(),
          from: String(c.from || `Talos Office <${c.user}>`).trim(),
        };
      }
    } catch (err) {
      console.warn('[PasswordReset] Could not load smtp_config from MongoDB:', err);
    }
    return null;
  }

  public async requestPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
    const trimmedEmail = email?.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      return { success: false, message: 'Vui lòng nhập địa chỉ email hợp lệ.' };
    }
    const smtpConfig = await this.resolveSmtpConfig();
    const genericMsg = smtpConfig
      ? 'Nếu email tồn tại trong hệ thống, mã xác nhận 6 số đã được gửi tới hộp thư của bạn (hiệu lực 15 phút). Vui lòng kiểm tra cả mục Thư rác (Spam).'
      : 'Nếu email tồn tại trong hệ thống, mã xác nhận 6 số đã được tạo (hiệu lực 15 phút). Liên hệ Admin hoặc kiểm tra nhật ký hệ thống để nhận mã.';
    const users = await getUserCollection();
    const document = await users.findOne({ email: trimmedEmail });
    if (!document) {
      return { success: true, message: genericMsg };
    }
    const account = this.toAccount(document);
    if (account.status === 'blocked' || account.status === 'rejected') {
      return { success: true, message: genericMsg };
    }
    const lastReqMs = toEpoch(document.resetRequestedAt);
    if (lastReqMs > 0 && Date.now() - lastReqMs < 60_000) {
      return { success: true, message: genericMsg };
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const resetCodeHash = crypto.createHash('sha256').update(code).digest('hex');
    const resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await users.updateOne(
      { _id: document._id },
      { $set: { resetCodeHash, resetCodeExpiresAt, resetRequestedAt: new Date(), resetAttempts: 0, updatedAt: new Date() } },
    );

    if (smtpConfig) {
      try {
        await sendPasswordResetEmail(smtpConfig, trimmedEmail, code);
        console.log(`[PasswordReset] Sent 6-digit verification code email to ${trimmedEmail}`);
        return { success: true, message: genericMsg };
      } catch (err: any) {
        console.error('[PasswordReset] SMTP send failed:', err?.message || err);
        return {
          success: false,
          message: `Không thể gửi email xác nhận qua SMTP (${err?.message || 'lỗi kết nối'}). Vui lòng kiểm tra cấu hình Gmail SMTP.`,
        };
      }
    }

    if (process.env.TALOS_DEV_LOG_RESET_CODE === 'true') {
      console.warn(`[PasswordReset] DEV code for ${trimmedEmail}: ${code} (expires in 15m)`);
    } else {
      console.warn(`[PasswordReset] SMTP not configured; reset code created for ${trimmedEmail}`);
    }
    return { success: true, message: genericMsg };
  }

  public async resetPasswordWithCode(
    email: string,
    code: string,
    newPassword: string,
  ): Promise<{ success: boolean; message: string }> {
    const trimmedEmail = email?.trim().toLowerCase();
    const trimmedCode = String(code || '').trim();
    if (!trimmedEmail || !/^\d{6}$/.test(trimmedCode)) {
      return { success: false, message: 'Vui lòng nhập email và mã xác nhận gồm 6 chữ số.' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { success: false, message: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
    }
    const users = await getUserCollection();
    const document = await users.findOne({ email: trimmedEmail });
    if (!document || !document.resetCodeHash || !document.resetCodeExpiresAt) {
      return { success: false, message: 'Mã xác nhận không hợp lệ hoặc chưa được yêu cầu.' };
    }
    const expiresMs = toEpoch(document.resetCodeExpiresAt);
    if (expiresMs <= 0 || expiresMs < Date.now()) {
      return { success: false, message: 'Mã xác nhận đã hết hạn. Vui lòng yêu cầu mã mới.' };
    }
    // Atomically increment resetAttempts BEFORE checking hash to block concurrent brute-force
    const incDoc = await users.findOneAndUpdate(
      {
        _id: document._id,
        resetCodeHash: document.resetCodeHash,
        $or: [{ resetAttempts: { $lt: 5 } }, { resetAttempts: { $exists: false } }],
      },
      { $inc: { resetAttempts: 1 } },
      { returnDocument: 'after' },
    );
    if (!incDoc) {
      await users.updateOne(
        { _id: document._id },
        { $unset: { resetCodeHash: '', resetCodeExpiresAt: '', resetRequestedAt: '', resetAttempts: '' } },
      );
      return { success: false, message: 'Đã vượt quá số lần thử sai. Vui lòng yêu cầu mã mới.' };
    }
    const expected = Buffer.from(document.resetCodeHash, 'hex');
    const actual = Buffer.from(crypto.createHash('sha256').update(trimmedCode).digest('hex'), 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      if (Number(incDoc.resetAttempts || 0) >= 5) {
        await users.updateOne(
          { _id: document._id },
          { $unset: { resetCodeHash: '', resetCodeExpiresAt: '', resetRequestedAt: '', resetAttempts: '' } },
        );
      }
      return { success: false, message: 'Mã xác nhận không chính xác.' };
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updRes = await users.updateOne(
      { _id: document._id, resetCodeHash: document.resetCodeHash },
      {
        $set: { passwordHash, updatedAt: new Date() },
        $unset: { resetCodeHash: '', resetCodeExpiresAt: '', resetRequestedAt: '', resetAttempts: '' },
      },
    );
    if (updRes.modifiedCount !== 1) {
      return { success: false, message: 'Mã xác nhận đã được sử dụng hoặc hết hạn.' };
    }
    return { success: true, message: 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới.' };
  }

  public async updateProfile(
    displayName: string,
  ): Promise<{ success: boolean; message: string; user?: Omit<UserAccount, 'passwordHash'> }> {
    const current = await this.getCurrentUser();
    if (!current) {
      return { success: false, message: 'Vui lòng đăng nhập để cập nhật hồ sơ.' };
    }
    const trimmed = String(displayName || '').trim();
    if (trimmed.length < 2) {
      return { success: false, message: 'Tên hiển thị phải có ít nhất 2 ký tự.' };
    }
    if (trimmed.length > 100) {
      return { success: false, message: 'Tên hiển thị tối đa 100 ký tự.' };
    }
    const users = await getUserCollection();
    const updated = await users.findOneAndUpdate(
      { _id: current.id },
      { $set: { displayName: trimmed, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!updated) {
      return { success: false, message: 'Không tìm thấy tài khoản người dùng.' };
    }
    const account = this.toAccount(updated);
    this.writeCachedUser(account);
    return {
      success: true,
      message: 'Đã cập nhật tên hiển thị thành công!',
      user: publicUser(account),
    };
  }

  public async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<{ success: boolean; message: string }> {
    const current = await this.getCurrentUser();
    if (!current) {
      return { success: false, message: 'Vui lòng đăng nhập để đổi mật khẩu.' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { success: false, message: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
    }
    const users = await getUserCollection();
    const document = await users.findOne({ _id: current.id });
    if (!document) {
      return { success: false, message: 'Không tìm thấy tài khoản người dùng.' };
    }
    if (!document.passwordHash) {
      return {
        success: false,
        message: 'Tài khoản Google chưa thiết lập mật khẩu. Vui lòng dùng nút "Gửi mã xác nhận qua Email" để tạo mật khẩu mới.',
      };
    }
    if (!currentPassword || !(await bcrypt.compare(currentPassword, document.passwordHash))) {
      return { success: false, message: 'Mật khẩu hiện tại không chính xác.' };
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await users.updateOne(
      { _id: document._id },
      { $set: { passwordHash, updatedAt: new Date() } },
    );
    return { success: true, message: 'Đã đổi mật khẩu thành công!' };
  }

  public async logout(): Promise<{ success: boolean; message: string }> {
    this.writeCurrentUserId(null);
    return { success: true, message: 'Đã đăng xuất tài khoản.' };
  }

  public async close(): Promise<void> {
    if (mongoClient) await mongoClient.close();
    mongoClient = undefined;
    userCollectionPromise = undefined;
  }

  public async getAllUsers(): Promise<Omit<UserAccount, 'passwordHash'>[]> {
    if (!(await this.isCurrentUserAdmin())) return [];
    const users = await getUserCollection();
    const documents = await users.find({}).sort({ createdAt: -1 }).toArray();
    return documents.map((document) => publicUser(this.toAccount(document)));
  }

  public async approveUser(userId: string, customPlanId?: UserAccount['planId']): Promise<{ success: boolean; message: string; user?: Omit<UserAccount, 'passwordHash'> }> {
    if (!(await this.isCurrentUserAdmin())) return { success: false, message: 'Chỉ Admin mới được duyệt tài khoản.' };
    const users = await getUserCollection();
    const document = await users.findOne({ _id: userId });
    if (!document) return { success: false, message: 'Không tìm thấy người dùng.' };
    const plan = SUBSCRIPTION_PLANS[customPlanId || document.planId || 'trial_3d'] || SUBSCRIPTION_PLANS.trial_3d;
    const now = new Date();
    const existingAccount = this.toAccount(document);
    const MAX_DATE_MS = 8640000000000000;
    const isInfiniteAdmin = existingAccount.role === 'admin' && existingAccount.expiresAt >= MAX_DATE_MS;
    const $set: Record<string, any> = {
      licenseStatus: 'APPROVED',
      isActive: true,
      planId: plan.id,
      approvedAt: now,
      updatedAt: now,
    };
    if (!isInfiniteAdmin) {
      const baseMs = Math.max(Number.isFinite(existingAccount.expiresAt) ? existingAccount.expiresAt : 0, now.getTime());
      $set.expiresAt = new Date(Math.min(baseMs + plan.durationMs, MAX_DATE_MS));
    }
    const updated = await users.findOneAndUpdate(
      { _id: userId },
      { $set, $unset: { lastAutoUninstallAt: '' } },
      { returnDocument: 'after' },
    );
    const result = updated;
    if (!result) return { success: false, message: 'Không tìm thấy người dùng.' };
    const user = this.toAccount(result);
    return { success: true, message: `Đã phê duyệt ${user.email} với gói ${plan.name}.`, user: publicUser(user) };
  }

  public async rejectUser(userId: string): Promise<{ success: boolean; message: string }> {
    if (!(await this.isCurrentUserAdmin())) return { success: false, message: 'Chỉ Admin mới được từ chối tài khoản.' };
    const users = await getUserCollection();
    const target = await users.findOne({ _id: userId });
    if (!target) return { success: false, message: 'Không tìm thấy người dùng.' };
    if (target.role === 'ADMIN' || target.role === 'SUPER_ADMIN') return { success: false, message: 'Không thể từ chối tài khoản Admin.' };
    await users.updateOne({ _id: userId }, { $set: { licenseStatus: 'REJECTED', isActive: false, updatedAt: new Date() } });
    return { success: true, message: `Đã từ chối tài khoản ${target.email}.` };
  }

  public async blockUser(userId: string): Promise<{ success: boolean; message: string }> {
    if (!(await this.isCurrentUserAdmin())) return { success: false, message: 'Chỉ Admin mới được khóa tài khoản.' };
    const users = await getUserCollection();
    const target = await users.findOne({ _id: userId });
    if (!target) return { success: false, message: 'Không tìm thấy người dùng.' };
    if (target.role === 'ADMIN' || target.role === 'SUPER_ADMIN') return { success: false, message: 'Không thể khóa tài khoản Admin.' };
    await users.updateOne({ _id: userId }, { $set: { licenseStatus: 'BLOCKED', isActive: false, updatedAt: new Date() } });
    return { success: true, message: `Đã khóa tài khoản ${target.email}.` };
  }

  public async deleteUser(userId: string): Promise<{ success: boolean; message: string }> {
    if (!(await this.isCurrentUserAdmin())) return { success: false, message: 'Chỉ Admin mới được xóa tài khoản.' };
    const users = await getUserCollection();
    const target = await users.findOne({ _id: userId });
    if (!target) return { success: false, message: 'Không tìm thấy người dùng.' };
    if (target.role === 'ADMIN' || target.role === 'SUPER_ADMIN') return { success: false, message: 'Không thể xóa tài khoản Admin.' };
    await users.deleteOne({ _id: userId });
    await mongoClient!.db(getDatabaseName(process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017/officex_db?replicaSet=rs0')).collection('Session').deleteMany({ userId });
    return { success: true, message: `Đã xóa tài khoản ${target.email}.` };
  }

  public async extendUserExpiry(userId: string, additionalDays: number): Promise<{ success: boolean; message: string; user?: Omit<UserAccount, 'passwordHash'> }> {
    if (!(await this.isCurrentUserAdmin())) return { success: false, message: 'Chỉ Admin mới được gia hạn tài khoản.' };
    const users = await getUserCollection();
    const target = await users.findOne({ _id: userId });
    if (!target) return { success: false, message: 'Không tìm thấy người dùng.' };
    const account = this.toAccount(target);
    const MAX_DATE_MS = 8640000000000000;
    const isInfinite = account.role === 'admin' && account.expiresAt >= MAX_DATE_MS;
    const $set: Record<string, any> = { licenseStatus: 'APPROVED', isActive: true, updatedAt: new Date() };
    if (!isInfinite) {
      const baseMs = Math.max(Number.isFinite(account.expiresAt) ? account.expiresAt : 0, Date.now());
      $set.expiresAt = new Date(Math.min(baseMs + additionalDays * 86400000, MAX_DATE_MS));
    }
    const updated = await users.findOneAndUpdate(
      { _id: userId },
      { $set },
      { returnDocument: 'after' },
    );
    if (!updated) return { success: false, message: 'Không tìm thấy người dùng.' };
    return { success: true, message: `Đã gia hạn ${additionalDays} ngày cho ${target.email}.`, user: publicUser(this.toAccount(updated)) };
  }

  public async resolveGoogleOAuthConfig(): Promise<GoogleOAuthConfig | null> {
    const fromEnv = readGoogleOAuthConfigFromEnv();
    if (fromEnv) return fromEnv;
    try {
      const users = await getUserCollection();
      const sysCol = users.db.collection<{ _id: string; config?: Partial<GoogleOAuthConfig> }>('SystemConfig');
      const doc = await sysCol.findOne({ _id: 'google_oauth_config' });
      const c = doc?.config;
      if (c && c.clientId) {
        return {
          clientId: String(c.clientId).trim(),
          ...(c.clientSecret ? { clientSecret: String(c.clientSecret).trim() } : {}),
        };
      }
    } catch (err) {
      console.warn('[GoogleOAuth] Could not load google_oauth_config from MongoDB:', err);
    }
    return null;
  }

  public async loginWithGoogle(
    profile: GoogleUserProfile,
  ): Promise<{ success: boolean; message: string; user?: Omit<UserAccount, 'passwordHash'>; isNew?: boolean; requiresPurchase?: boolean }> {
    const email = profile.email?.trim().toLowerCase();
    if (!email || !profile.googleId) {
      return { success: false, message: 'Không nhận được thông tin email hợp lệ từ Google.' };
    }
    if (!profile.emailVerified) {
      return { success: false, message: 'Email Google chưa được xác minh. Vui lòng xác minh email trước khi đăng nhập.' };
    }

    const users = await getUserCollection();
    const existing = await users.findOne({ email });
    const now = new Date();

    if (existing) {
      const account = this.toAccount(existing);
      if (account.status === 'blocked' || account.status === 'rejected') {
        return { success: false, message: `Tài khoản ${email} đã bị khóa hoặc từ chối. Vui lòng liên hệ Quản trị viên.` };
      }
      const updated = await users.findOneAndUpdate(
        { _id: existing._id },
        {
          $set: {
            googleId: profile.googleId,
            authProvider: 'google',
            ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
            ...(existing.displayName ? {} : { displayName: profile.fullName }),
            lastLoginAt: now,
            updatedAt: now,
          },
        },
        { returnDocument: 'after' },
      );
      const user = this.toAccount(updated || existing);
      this.writeCurrentUserId(user.id);
      this.writeCachedUser(user);
      const hasLicense = user.role === 'admin' || (user.status === 'approved' && Date.now() < user.expiresAt);
      return {
        success: true,
        isNew: false,
        requiresPurchase: !hasLicense,
        message: hasLicense
          ? `Đăng nhập Google thành công! Chào mừng ${user.fullName}.`
          : `Đăng nhập Google thành công! Tài khoản chưa có bản quyền — vui lòng chọn gói để sử dụng ứng dụng.`,
        user: publicUser(user),
      };
    }

    // Create new Google user directly in UNLICENSED state so they can enter Launcher
    // and see the purchase/pricing modal whenever they click any Office app.
    const doc: MongoUserDocument = {
      _id: crypto.randomUUID(),
      email,
      passwordHash: '',
      displayName: profile.fullName || email.split('@')[0],
      role: 'USER',
      isActive: true,
      licenseStatus: 'UNLICENSED',
      planId: 'none',
      authProvider: 'google',
      googleId: profile.googleId,
      avatarUrl: profile.avatarUrl,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      expiresAt: new Date(0),
      licenseKey: '',
      issuedBy: 'OfficeX',
      registeredDeviceFingerprint: this.getDeviceFingerprintInfo().deviceId,
      registeredIp: this.getDeviceFingerprintInfo().primaryIp,
    };

    try {
      await users.insertOne(doc);
    } catch (err: any) {
      if (err?.code === 11000) {
        return this.loginWithGoogle(profile);
      }
      throw err;
    }

    const user = this.toAccount(doc);
    this.writeCurrentUserId(user.id);
    this.writeCachedUser(user);
    return {
      success: true,
      isNew: true,
      requiresPurchase: true,
      message: `Chào mừng ${user.fullName}! Tài khoản chưa có bản quyền — hãy chọn gói để mở khóa Word, Excel, PowerPoint & AI.`,
      user: publicUser(user),
    };
  }

  private async getPaymentCollection(): Promise<Collection<MongoPaymentRequestDoc>> {
    const users = await getUserCollection();
    return users.db.collection<MongoPaymentRequestDoc>('PaymentRequests');
  }

  private toPaymentRecord(doc: MongoPaymentRequestDoc): PaymentRequestRecord {
    return {
      id: doc._id,
      userId: doc.userId,
      email: doc.email,
      fullName: doc.fullName,
      planId: doc.planId,
      planName: doc.planName,
      amountVnd: doc.amountVnd,
      transferContent: doc.transferContent,
      bankCode: doc.bankCode,
      bankName: doc.bankName,
      accountNumber: doc.accountNumber,
      accountName: doc.accountName,
      qrUrl: doc.qrUrl,
      status: doc.status,
      createdAt: toEpoch(doc.createdAt, Date.now()),
      updatedAt: toEpoch(doc.updatedAt, Date.now()),
      confirmedSentAt: toEpoch(doc.confirmedSentAt) || undefined,
      resolvedAt: toEpoch(doc.resolvedAt) || undefined,
    };
  }

  public async createPaymentRequest(
    planId: '1m' | '3m' | '6m' | '1y',
  ): Promise<{ success: boolean; message: string; request?: PaymentRequestRecord }> {
    const current = await this.getCurrentUser();
    if (!current) return { success: false, message: 'Vui lòng đăng nhập trước khi mua bản quyền.' };
    if (current.status === 'blocked') return { success: false, message: 'Tài khoản đã bị khóa.' };
    const plan = SUBSCRIPTION_PLANS[planId];
    if (!plan || plan.id === 'trial_3d' || plan.amountVnd <= 0) {
      return { success: false, message: 'Gói bản quyền không hợp lệ.' };
    }

    const col = await this.getPaymentCollection();
    const orderCode = `TL${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const transferContent = orderCode;
    const qrUrl = buildVietQrUrl(plan.amountVnd, transferContent);
    const now = new Date();
    const doc: MongoPaymentRequestDoc = {
      _id: orderCode,
      userId: current.id,
      email: current.email,
      fullName: current.fullName,
      planId: plan.id as '1m' | '3m' | '6m' | '1y',
      planName: plan.name,
      amountVnd: plan.amountVnd,
      transferContent,
      bankCode: VIETQR_BANK_CONFIG.bankCode,
      bankName: VIETQR_BANK_CONFIG.bankName,
      accountNumber: VIETQR_BANK_CONFIG.accountNumber,
      accountName: VIETQR_BANK_CONFIG.accountName,
      qrUrl,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    await col.insertOne(doc);
    return {
      success: true,
      message: `Đã tạo mã thanh toán ${orderCode}. Vui lòng quét mã QR VPBank và bấm "Tôi đã thanh toán".`,
      request: this.toPaymentRecord(doc),
    };
  }

  public async confirmPaymentSent(
    requestId: string,
  ): Promise<{ success: boolean; message: string; request?: PaymentRequestRecord }> {
    const current = await this.getCurrentUser();
    if (!current) return { success: false, message: 'Vui lòng đăng nhập.' };
    const col = await this.getPaymentCollection();
    const existing = await col.findOne({ _id: String(requestId || '').trim() });
    if (!existing || existing.userId !== current.id) {
      return { success: false, message: 'Không tìm thấy yêu cầu thanh toán.' };
    }
    if (existing.status === 'approved') {
      return { success: true, message: 'Đơn thanh toán này đã được duyệt.', request: this.toPaymentRecord(existing) };
    }
    if (existing.status === 'rejected') {
      return { success: false, message: 'Đơn thanh toán này đã bị từ chối.', request: this.toPaymentRecord(existing) };
    }
    if (existing.status === 'approving') {
      return { success: false, message: 'Đơn thanh toán đang được Admin xử lý.', request: this.toPaymentRecord(existing) };
    }
    if (existing.status === 'awaiting_approval') {
      return { success: true, message: `Đơn ${existing._id} đã được gửi tới Quản trị viên, vui lòng chờ đối chiếu.`, request: this.toPaymentRecord(existing) };
    }

    const now = new Date();
    const updated = await col.findOneAndUpdate(
      { _id: existing._id, status: 'pending' },
      { $set: { status: 'awaiting_approval', confirmedSentAt: now, updatedAt: now } },
      { returnDocument: 'after' },
    );
    const rec = this.toPaymentRecord(updated || existing);

    // Notify admin via configured Gmail SMTP (best-effort; never fail the user's request if SMTP hiccups).
    if (updated) {
      try {
        const smtp = await this.resolveSmtpConfig();
        if (smtp) {
          const adminEmail = process.env.ADMIN_NOTIFY_EMAIL || smtp.user;
          await sendPaymentRequestAdminEmail(smtp, adminEmail, rec);
        }
      } catch (err: any) {
        console.warn('[PaymentRequest] Admin email notify failed:', err?.message || err);
      }
    }

    return {
      success: true,
      message: `Đã gửi yêu cầu xác nhận đơn ${rec.id} tới Quản trị viên. Gói bản quyền sẽ được kích hoạt ngay sau khi đối chiếu.`,
      request: rec,
    };
  }

  public async getPaymentRequests(): Promise<PaymentRequestRecord[]> {
    if (!(await this.isCurrentUserAdmin())) return [];
    const col = await this.getPaymentCollection();
    const docs = await col.find({}).sort({ createdAt: -1 }).limit(200).toArray();
    return docs.map((d) => this.toPaymentRecord(d));
  }

  public async approvePaymentRequest(
    requestId: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!(await this.isCurrentUserAdmin())) return { success: false, message: 'Chỉ Admin mới được duyệt đơn thanh toán.' };
    const col = await this.getPaymentCollection();
    const cleanId = String(requestId || '').trim();
    const reqDoc = await col.findOne({ _id: cleanId });
    if (!reqDoc) return { success: false, message: 'Không tìm thấy đơn thanh toán.' };
    if (reqDoc.status === 'approved') return { success: true, message: 'Đơn này đã được duyệt trước đó.' };
    if (reqDoc.status === 'rejected') return { success: false, message: 'Đơn này đã bị từ chối.' };

    const plan = SUBSCRIPTION_PLANS[reqDoc.planId];
    if (!plan) return { success: false, message: 'Gói bản quyền không hợp lệ.' };

    const prevStatus = reqDoc.status;
    const now = new Date();
    const claimed = await col.findOneAndUpdate(
      { _id: reqDoc._id, status: { $in: ['pending', 'awaiting_approval'] } },
      { $set: { status: 'approving', approvingAt: now, updatedAt: now } },
      { returnDocument: 'after' },
    );
    if (!claimed) {
      return { success: false, message: `Đơn ${reqDoc._id} đang được xử lý hoặc đã hoàn tất.` };
    }

    let userUpdated = false;
    try {
      const users = await getUserCollection();
      const target = await users.findOne({ _id: reqDoc.userId });
      if (!target) {
        await col.updateOne({ _id: reqDoc._id, status: 'approving' }, { $set: { status: prevStatus, updatedAt: new Date() } });
        return { success: false, message: 'Không tìm thấy tài khoản người dùng.' };
      }

      const account = this.toAccount(target);
      const MAX_DATE_MS = 8640000000000000;
      const isInfinite = account.role === 'admin' && account.expiresAt >= MAX_DATE_MS;
      const licenseKey = account.licenseKey || `WPS-2026-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
      const $set: Record<string, any> = {
        licenseStatus: 'APPROVED',
        isActive: true,
        planId: plan.id,
        approvedAt: now,
        licenseKey,
        updatedAt: now,
      };
      if (!isInfinite) {
        const baseMs = Math.max(Number.isFinite(account.expiresAt) ? account.expiresAt : 0, Date.now());
        $set.expiresAt = new Date(Math.min(baseMs + plan.durationMs, MAX_DATE_MS));
      }

      await users.updateOne({ _id: target._id }, { $set, $unset: { lastAutoUninstallAt: '' } });
      userUpdated = true;
      await col.updateOne({ _id: reqDoc._id }, { $set: { status: 'approved', resolvedAt: new Date(), updatedAt: new Date() } });
      return {
        success: true,
        message: `Đã duyệt đơn ${reqDoc._id} và kích hoạt ${plan.name} cho ${reqDoc.email}!`,
      };
    } catch (err) {
      if (!userUpdated) {
        await col.updateOne({ _id: reqDoc._id, status: 'approving' }, { $set: { status: prevStatus, updatedAt: new Date() } }).catch(() => {});
      }
      throw err;
    }
  }

  public async rejectPaymentRequest(
    requestId: string,
  ): Promise<{ success: boolean; message: string }> {
    if (!(await this.isCurrentUserAdmin())) return { success: false, message: 'Chỉ Admin mới được từ chối đơn thanh toán.' };
    const col = await this.getPaymentCollection();
    const reqDoc = await col.findOne({ _id: String(requestId || '').trim() });
    if (!reqDoc) return { success: false, message: 'Không tìm thấy đơn thanh toán.' };
    if (reqDoc.status === 'approved') return { success: false, message: 'Không thể từ chối đơn đã được duyệt.' };
    if (reqDoc.status === 'approving') return { success: false, message: 'Đơn đang được xử lý, vui lòng thử lại sau.' };
    const now = new Date();
    const res = await col.updateOne(
      { _id: reqDoc._id, status: { $in: ['pending', 'awaiting_approval'] } },
      { $set: { status: 'rejected', resolvedAt: now, updatedAt: now } },
    );
    if (res.modifiedCount !== 1) {
      return { success: false, message: 'Đơn đã thay đổi trạng thái trước đó.' };
    }
    return { success: true, message: `Đã từ chối đơn thanh toán ${reqDoc._id}.` };
  }

  public async upgradePlan(planId: UserAccount['planId']): Promise<{ success: boolean; message: string }> {
    const current = await this.getCurrentUser();
    if (!current) return { success: false, message: 'Vui lòng đăng nhập trước khi mua bản quyền.' };
    if (current.role !== 'admin') {
      return {
        success: false,
        message: 'Vui lòng quét mã QR chuyển khoản VPBank và bấm "Tôi đã thanh toán" để Admin duyệt kích hoạt gói.',
      };
    }
    const plan = SUBSCRIPTION_PLANS[planId];
    if (!plan || plan.id === 'trial_3d') return { success: false, message: 'Gói bản quyền không hợp lệ.' };
    const MAX_DATE_MS = 8640000000000000;
    const isInfinite = current.expiresAt >= MAX_DATE_MS;
    const $set: Record<string, any> = { planId: plan.id, licenseStatus: 'APPROVED', isActive: true, updatedAt: new Date() };
    if (!isInfinite) {
      const baseMs = Math.max(Number.isFinite(current.expiresAt) ? current.expiresAt : 0, Date.now());
      $set.expiresAt = new Date(Math.min(baseMs + plan.durationMs, MAX_DATE_MS));
    }
    const users = await getUserCollection();
    await users.updateOne({ _id: current.id }, { $set, $unset: { lastAutoUninstallAt: '' } });
    return { success: true, message: `Gia hạn thành công gói ${plan.name}.` };
  }

  public async canInstallApps(): Promise<{ allowed: boolean; reason?: string }> {
    const status = await this.getStatus();
    if (!status.isLoggedIn) return { allowed: false, reason: 'Vui lòng đăng nhập trước khi cài đặt ứng dụng.' };
    if (status.isAdmin) return { allowed: true };
    if (status.isPendingApproval) return { allowed: false, reason: 'Tài khoản đang chờ quản trị viên phê duyệt.' };
    if (!status.isExpired) return { allowed: true };
    return { allowed: false, reason: 'Bản quyền đã hết hạn. Vui lòng gia hạn.' };
  }

  public async resetInstallBlock(userId?: string): Promise<{ success: boolean; message: string }> {
    const current = await this.getCurrentUser();
    const targetId = userId || current?.id;
    if (!targetId) return { success: false, message: 'Không xác định được người dùng cần reset.' };
    if (userId && userId !== current?.id && current?.role !== 'admin') return { success: false, message: 'Chỉ Admin mới được reset cho tài khoản khác.' };
    const users = await getUserCollection();
    const result = await users.updateOne({ _id: targetId }, { $unset: { lastAutoUninstallAt: '' }, $set: { updatedAt: new Date() } });
    return result.matchedCount ? { success: true, message: 'Đã reset trạng thái cài đặt.' } : { success: false, message: 'Không tìm thấy người dùng.' };
  }

  public async checkAndEnforceExpiry(installerService: WindowsAppInstallerService): Promise<{ isExpired: boolean; autoUninstalled: string[] }> {
    const status = await this.getStatus();
    if (!status.isLoggedIn || !status.isExpired || status.isAdmin) return { isExpired: status.isExpired, autoUninstalled: [] };
    const current = await this.getCurrentUser();
    if (!current || (current.lastAutoUninstallAt && Date.now() - current.lastAutoUninstallAt <= 3600000)) {
      return { isExpired: true, autoUninstalled: [] };
    }

    const autoUninstalled: string[] = [];
    try {
      const appStatuses = await installerService.getAllAppsStatus();
      for (const appId of Object.keys(WORKPLACE_APPS)) {
        if (appStatuses[appId]?.isInstalled) {
          await installerService.uninstallApp(appId);
          autoUninstalled.push(appId);
        }
      }
    } catch (error) {
      console.error('[LicenseEnforcement] Error during batch uninstall:', error);
    }
    const users = await getUserCollection();
    await users.updateOne({ _id: current.id }, { $set: { lastAutoUninstallAt: new Date(), updatedAt: new Date() } });
    return { isExpired: true, autoUninstalled };
  }
}