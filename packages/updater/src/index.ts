import { injectable } from 'tsyringe';
import { EventEmitter } from 'events';
import { autoUpdater } from 'electron-updater';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';
import * as zlib from 'zlib';
import * as http from 'http';
import * as https from 'https';

export interface OtaManifest {
  version: string;
  releasedAt?: string;
  notes?: string;
  bundleUrl?: string;
  sha256?: string;
  signature?: string;
  sizeBytes?: number;
  requiresInstaller?: boolean;
  installerUrl?: string;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion?: string;
  notes?: string;
  bundleUrl?: string;
  sha256?: string;
  signature?: string;
  sizeBytes?: number;
  feedUrl?: string;
  error?: string;
}

// Public Ed25519 key for verifying signed OTA manifests (private key stays strictly in .env.ota / CI secret).
export const OTA_SIGNING_PUBLIC_KEY_B64 =
  'LS0tLS1CRUdJTiBQVUJMSUMgS0VZLS0tLS0KTUNvd0JRWURLMlZ3QXlFQTQ4SjlDWExETGh4MHFtTHFzVkVhTTV0THRDeHZ5QTg5T3NHbFZQcWdvODQ9Ci0tLS0tRU5EIFBVQkxJQyBLRVktLS0tLQo=';

export function verifyOtaSignature(
  version: string,
  sha256: string,
  signatureB64: string,
  publicKeyB64: string = OTA_SIGNING_PUBLIC_KEY_B64
): boolean {
  try {
    if (!version || !sha256 || !signatureB64 || !publicKeyB64) return false;
    const pubPem = Buffer.from(publicKeyB64.trim(), 'base64').toString('utf-8');
    const payload = Buffer.from(`${version.trim()}|${sha256.trim().toLowerCase()}`, 'utf-8');
    const sigBuf = Buffer.from(signatureB64.trim(), 'base64');
    return crypto.verify(null, payload, pubPem, sigBuf);
  } catch {
    return false;
  }
}

const DEFAULT_MANIFEST_URL =
  'https://raw.githubusercontent.com/taductoi1596-stack/OfficeX/main/ota/ota-manifest.json';

export function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function extractZipBuffer(zipBuf: Buffer, destDir: string): string[] {
  const extracted: string[] = [];
  // Find End of Central Directory record (0x06054b50) from end
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuf.length - 65558);
  for (let i = zipBuf.length - 22; i >= minOffset; i--) {
    if (
      zipBuf[i] === 0x50 &&
      zipBuf[i + 1] === 0x4b &&
      zipBuf[i + 2] === 0x05 &&
      zipBuf[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: EOCD signature not found');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true });

  for (let idx = 0; idx < totalEntries && cdOffset + 46 <= zipBuf.length; idx++) {
    if (
      zipBuf[cdOffset] !== 0x50 ||
      zipBuf[cdOffset + 1] !== 0x4b ||
      zipBuf[cdOffset + 2] !== 0x01 ||
      zipBuf[cdOffset + 3] !== 0x02
    ) {
      break;
    }

    const compressionMethod = zipBuf.readUInt16LE(cdOffset + 10);
    const compressedSize = zipBuf.readUInt32LE(cdOffset + 20);
    const fileNameLen = zipBuf.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuf.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuf.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(cdOffset + 42);

    const rawName = zipBuf
      .subarray(cdOffset + 46, cdOffset + 46 + fileNameLen)
      .toString('utf8')
      .replace(/\\/g, '/');

    cdOffset += 46 + fileNameLen + extraLen + commentLen;

    if (!rawName || rawName.endsWith('/')) {
      if (rawName) {
        const safeDir = path.resolve(resolvedDest, rawName);
        if (safeDir.startsWith(resolvedDest + path.sep)) {
          fs.mkdirSync(safeDir, { recursive: true });
        }
      }
      continue;
    }

    const targetPath = path.resolve(resolvedDest, rawName);
    if (!targetPath.startsWith(resolvedDest + path.sep)) {
      throw new Error(`Unsafe ZIP path traversal: ${rawName}`);
    }

    // Read local file header to find exact data offset
    if (localHeaderOffset + 30 > zipBuf.length) continue;
    const localNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compressedSize);

    let outBuf: Buffer;
    if (compressionMethod === 0) {
      outBuf = compData;
    } else if (compressionMethod === 8) {
      outBuf = zlib.inflateRawSync(compData);
    } else {
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for ${rawName}`);
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, outBuf);
    extracted.push(rawName);
  }

  return extracted;
}

function getUserDataDir(): string {
  try {
    return require('electron').app.getPath('userData');
  } catch {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'Talos Office');
  }
}

function httpGetBuffer(
  urlStr: string,
  onProgress?: (received: number, total: number) => void,
  redirectsLeft = 5
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const client = urlStr.startsWith('https://') ? https : http;
    const req = client.get(
      urlStr,
      { headers: { 'User-Agent': 'TalosOffice-Updater/1.0', 'Cache-Control': 'no-cache' } },
      (res) => {
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          httpGetBuffer(nextUrl, onProgress, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status} while fetching ${urlStr}`));
          return;
        }

        const total = parseInt(String(res.headers['content-length'] || '0'), 10) || 0;
        const chunks: Buffer[] = [];
        let received = 0;

        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          received += chunk.length;
          onProgress?.(received, total);
        });
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.setTimeout(12000, () => {
      req.destroy(new Error(`Request timeout fetching ${urlStr}`));
    });
    req.on('error', reject);
  });
}

export function applyPendingOtaSync(userDataDir?: string): boolean {
  const baseDir = userDataDir || getUserDataDir();
  const pendingApps = path.join(baseDir, 'ota-apps-pending');
  const pendingVersion = path.join(baseDir, 'ota-version.pending.json');
  const liveApps = path.join(baseDir, 'ota-apps');
  const liveVersion = path.join(baseDir, 'ota-version.json');
  const backupApps = path.join(baseDir, 'ota-apps-backup');

  if (!fs.existsSync(pendingApps)) return false;

  try {
    if (fs.existsSync(backupApps)) {
      fs.rmSync(backupApps, { recursive: true, force: true });
    }
    if (fs.existsSync(liveApps)) {
      try {
        fs.renameSync(liveApps, backupApps);
      } catch {
        fs.rmSync(liveApps, { recursive: true, force: true });
      }
    }
    fs.mkdirSync(path.dirname(liveApps), { recursive: true });
    fs.renameSync(pendingApps, liveApps);
    if (fs.existsSync(pendingVersion)) {
      try {
        fs.copyFileSync(pendingVersion, liveVersion);
        fs.unlinkSync(pendingVersion);
      } catch {}
    }
    if (fs.existsSync(backupApps)) {
      try { fs.rmSync(backupApps, { recursive: true, force: true }); } catch {}
    }
    console.log('[OTA] Applied staged update to', liveApps);
    return true;
  } catch (err) {
    console.error('[OTA] Failed to apply pending update:', err);
    if (!fs.existsSync(liveApps) && fs.existsSync(backupApps)) {
      try { fs.renameSync(backupApps, liveApps); } catch {}
    }
    return false;
  }
}

@injectable()
export class VersionManager {
  public getOtaVersionFile(): string {
    return path.join(getUserDataDir(), 'ota-version.json');
  }

  public getPendingOtaVersionFile(): string {
    return path.join(getUserDataDir(), 'ota-version.pending.json');
  }

  public getOtaAppsDir(): string {
    return path.join(getUserDataDir(), 'ota-apps');
  }

  public getPendingOtaAppsDir(): string {
    return path.join(getUserDataDir(), 'ota-apps-pending');
  }

  public getConfigFile(): string {
    return path.join(getUserDataDir(), 'ota-config.json');
  }

  public getFeedUrl(): string {
    if (process.env.TALOS_OTA_URL?.trim()) {
      return process.env.TALOS_OTA_URL.trim();
    }
    try {
      const cfgPath = this.getConfigFile();
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
        if (cfg?.manifestUrl && typeof cfg.manifestUrl === 'string') {
          return cfg.manifestUrl.trim();
        }
      }
    } catch {}
    return DEFAULT_MANIFEST_URL;
  }

  public setFeedUrl(manifestUrl: string): void {
    const cfgPath = this.getConfigFile();
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    fs.writeFileSync(cfgPath, JSON.stringify({ manifestUrl }, null, 2), 'utf-8');
  }

  public getCurrentVersion(): string {
    let baseVersion = '1.0.0';
    try {
      baseVersion = require('electron').app.getVersion() || '1.0.0';
    } catch {}

    try {
      const otaFile = this.getOtaVersionFile();
      if (fs.existsSync(otaFile)) {
        const info = JSON.parse(fs.readFileSync(otaFile, 'utf-8'));
        if (info?.version && compareSemver(info.version, baseVersion) > 0) {
          return String(info.version);
        }
      }
    } catch {}

    return baseVersion;
  }

  public async fetchRemoteManifest(): Promise<OtaManifest | null> {
    const feedUrl = this.getFeedUrl();
    const sep = feedUrl.includes('?') ? '&' : '?';
    const bustUrl = `${feedUrl}${sep}t=${Date.now()}`;
    const buf = await httpGetBuffer(bustUrl);
    const jsonText = buf.toString('utf-8').replace(/^\uFEFF/, '');
    return JSON.parse(jsonText) as OtaManifest;
  }

  public async checkForUpdates(): Promise<UpdateCheckResult> {
    const currentVersion = this.getCurrentVersion();
    const feedUrl = this.getFeedUrl();
    try {
      const manifest = await this.fetchRemoteManifest();
      if (manifest?.version && compareSemver(manifest.version, currentVersion) > 0) {
        return {
          hasUpdate: true,
          currentVersion,
          latestVersion: manifest.version,
          notes: manifest.notes || '',
          bundleUrl: manifest.bundleUrl,
          sha256: manifest.sha256,
          signature: manifest.signature,
          sizeBytes: manifest.sizeBytes,
          feedUrl,
        };
      }
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: manifest?.version || currentVersion,
        notes: manifest?.notes || '',
        feedUrl,
      };
    } catch (err: any) {
      // Fallback: electron-updater if configured
      try {
        const result = await autoUpdater.checkForUpdates();
        if (result?.updateInfo?.version && compareSemver(result.updateInfo.version, currentVersion) > 0) {
          return {
            hasUpdate: true,
            currentVersion,
            latestVersion: result.updateInfo.version,
            feedUrl: 'electron-updater',
          };
        }
      } catch {}
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        feedUrl,
        error: err?.message || 'Không thể kết nối máy chủ cập nhật',
      };
    }
  }
}

@injectable()
export class DownloadManager extends EventEmitter {
  private isDownloading = false;
  private activeOtaPromise: Promise<void> | null = null;

  public async downloadAndExtractOta(
    manifest: {
      latestVersion: string;
      bundleUrl: string;
      sha256?: string;
      signature?: string;
      notes?: string;
    },
    pendingAppsDir: string,
    pendingVersionFile: string,
    options?: { requireSignature?: boolean; publicKeyB64?: string }
  ): Promise<void> {
    const requireSignature = options?.requireSignature !== false;
    const publicKeyB64 = options?.publicKeyB64 || OTA_SIGNING_PUBLIC_KEY_B64;
    if (this.activeOtaPromise) return this.activeOtaPromise;
    this.isDownloading = true;
    const stagingDir = path.join(path.dirname(pendingAppsDir), 'ota-staging');

    this.activeOtaPromise = (async () => {
    try {
      this.emit('progress', {
        progress: 5,
        status: `Đang kết nối tải bản cập nhật v${manifest.latestVersion}...`,
      });

      const zipBuf = await httpGetBuffer(manifest.bundleUrl, (received, total) => {
        const ratio = total > 0 ? Math.min(1, received / total) : 0.5;
        const pct = Math.round(5 + ratio * 65);
        const mbDone = (received / 1024 / 1024).toFixed(2);
        const mbTotal = total > 0 ? ` / ${(total / 1024 / 1024).toFixed(2)} MB` : '';
        this.emit('progress', {
          progress: pct,
          status: `Đang tải bản cập nhật v${manifest.latestVersion} (${mbDone}${mbTotal})...`,
        });
      });

      const actualHash = crypto.createHash('sha256').update(zipBuf).digest('hex').toLowerCase();
      if (requireSignature && !manifest.sha256) {
        throw new Error('Gói cập nhật thiếu mã băm SHA-256 — đã từ chối vì lý do bảo mật.');
      }
      if (manifest.sha256) {
        this.emit('progress', { progress: 73, status: 'Đang xác minh mã băm SHA-256...' });
        if (actualHash !== manifest.sha256.trim().toLowerCase()) {
          throw new Error(`Checksum không khớp! Mong đợi ${manifest.sha256}, thực tế ${actualHash}`);
        }
      }

      if (requireSignature) {
        this.emit('progress', { progress: 77, status: 'Đang xác minh chữ ký số Ed25519...' });
        if (!manifest.signature) {
          throw new Error('Gói cập nhật thiếu chữ ký số Ed25519 — đã từ chối cài đặt.');
        }
        const sigValid = verifyOtaSignature(
          manifest.latestVersion,
          actualHash,
          manifest.signature,
          publicKeyB64
        );
        if (!sigValid) {
          throw new Error('Chữ ký số Ed25519 không hợp lệ! Gói cập nhật có thể đã bị chỉnh sửa.');
        }
      }

      this.emit('progress', { progress: 82, status: 'Đang giải nén gói cập nhật...' });
      if (fs.existsSync(stagingDir)) {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      }
      extractZipBuffer(zipBuf, stagingDir);

      this.emit('progress', { progress: 92, status: 'Đang chuẩn bị gói cài đặt nóng...' });
      if (fs.existsSync(pendingAppsDir)) {
        fs.rmSync(pendingAppsDir, { recursive: true, force: true });
      }
      fs.mkdirSync(path.dirname(pendingAppsDir), { recursive: true });
      fs.renameSync(stagingDir, pendingAppsDir);

      fs.writeFileSync(
        pendingVersionFile,
        JSON.stringify(
          {
            version: manifest.latestVersion,
            notes: manifest.notes || '',
            updatedAt: new Date().toISOString(),
          },
          null,
          2
        ),
        'utf-8'
      );

      this.emit('progress', {
        progress: 100,
        status: `Cập nhật v${manifest.latestVersion} thành công! Bấm Khởi động lại để áp dụng.`,
        readyToRestart: true,
        latestVersion: manifest.latestVersion,
      });
    } finally {
      this.isDownloading = false;
      this.activeOtaPromise = null;
      try {
        if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true });
      } catch {}
    }
    })();
    return this.activeOtaPromise;
  }

  public async startDownload(): Promise<void> {
    if (this.isDownloading) return;
    this.isDownloading = true;

    return new Promise((resolve, reject) => {
      autoUpdater.on('download-progress', (progressObj) => {
        this.emit('progress', {
          progress: progressObj.percent,
          status: 'Đang tải gói cài đặt...',
        });
      });

      autoUpdater.on('update-downloaded', () => {
        this.isDownloading = false;
        this.emit('progress', {
          progress: 100,
          status: 'Tải hoàn tất! Sẵn sàng khởi động lại.',
          readyToRestart: true,
        });
        resolve();
      });

      autoUpdater.on('error', (error) => {
        this.isDownloading = false;
        reject(error);
      });

      autoUpdater.downloadUpdate().catch(reject);
    });
  }
}

@injectable()
export class UpdateService {
  private otaApplied = false;

  constructor(
    private versionManager: VersionManager,
    private downloadManager: DownloadManager
  ) {
    try {
      autoUpdater.autoDownload = false;
      autoUpdater.autoInstallOnAppQuit = true;
    } catch {}
  }

  public getCurrentVersion(): string {
    return this.versionManager.getCurrentVersion();
  }

  public setFeedUrl(url: string): void {
    this.versionManager.setFeedUrl(url);
  }

  public getFeedUrl(): string {
    return this.versionManager.getFeedUrl();
  }

  public async checkForUpdates(): Promise<UpdateCheckResult> {
    return this.versionManager.checkForUpdates();
  }

  public async checkAndDownload(onProgress: (data: any) => void): Promise<boolean> {
    const check = await this.versionManager.checkForUpdates();
    if (!check.hasUpdate || !check.latestVersion) {
      onProgress({
        progress: 100,
        status: check.error
          ? `Lỗi kiểm tra cập nhật: ${check.error}`
          : `Bạn đang dùng phiên bản mới nhất (v${check.currentVersion}).`,
        upToDate: !check.error,
        error: check.error,
        latestVersion: check.currentVersion,
      });
      return false;
    }

    this.downloadManager.on('progress', onProgress);
    try {
      if (check.bundleUrl) {
        await this.downloadManager.downloadAndExtractOta(
          {
            latestVersion: check.latestVersion,
            bundleUrl: check.bundleUrl,
            sha256: check.sha256,
            signature: check.signature,
            notes: check.notes,
          },
          this.versionManager.getPendingOtaAppsDir(),
          this.versionManager.getPendingOtaVersionFile()
        );
        this.otaApplied = true;
        return true;
      }

      await this.downloadManager.startDownload();
      return true;
    } catch (err: any) {
      onProgress({
        progress: 0,
        status: `Cập nhật thất bại: ${err?.message || 'Lỗi không xác định'}`,
        error: err?.message,
      });
      return false;
    } finally {
      this.downloadManager.off('progress', onProgress);
    }
  }

  public quitAndInstall() {
    if (this.otaApplied) {
      try {
        const { app } = require('electron');
        app.relaunch();
        app.exit(0);
        return;
      } catch (e) {
        console.error('[UpdateService] Relaunch failed:', e);
      }
    }
    try {
      autoUpdater.quitAndInstall();
    } catch (e) {
      console.error('[UpdateService] quitAndInstall failed:', e);
    }
  }
}
