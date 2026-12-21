import 'reflect-metadata';
import {
  ServiceContainer,
  AppLifecycleService,
  StartupOrchestrator,
  StartupPhase,
  ShutdownManager,
  ShutdownPhase,
  ApiGatewayService,
  ApiIpcHandler,
  ILogger,
} from '@officex/desktop-runtime';

class ConsoleLogger extends ILogger {
  _isLogger = true;
  info(msg: string, ...args: any[]) { console.log('[INFO]', msg, ...args); }
  warn(msg: string, ...args: any[]) { console.warn('[WARN]', msg, ...args); }
  error(msg: string, ...args: any[]) { console.error('[ERROR]', msg, ...args); }
}
import { IpcRouter } from '@officex/ipc';
import { WindowFactory, WindowRegistry } from '@officex/window-manager';
import { FileService, DocumentLoader } from '@officex/file-system';
import { UpdateService, VersionManager, DownloadManager, applyPendingOtaSync, compareSemver } from '@officex/updater';
import { RecoveryManager } from '@officex/recovery';
import { DialogService } from '@officex/platform-dialogs';
import { ClipboardService } from '@officex/platform-clipboard';
import { NotificationService } from '@officex/platform-notifications';
import {
  WindowsAppInstallerService,
  WORKPLACE_APPS,
  LicenseService,
  SUBSCRIPTION_PLANS,
  AiConfigService,
  signInWithGoogleLoopback,
} from '@officex/registry';
import { app, Tray, Menu, nativeImage, BrowserWindow as ElectronBrowserWindow, ipcMain as electronIpcMain } from 'electron';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

// ── Path Authorization & Guard Helpers ───────────────────────────────────────
const authorizedPaths = new Set<string>();

const ALLOWED_OFFICE_EXTENSIONS = new Set([
  '.docx', '.doc', '.dotx', '.rtf', '.odt', '.txt', '.md', '.oxdoc', '.pdf',
  '.xlsx', '.xls', '.xlsm', '.xltx', '.csv', '.tsv', '.ods',
  '.pptx', '.ppt', '.potx', '.odp', '.json',
]);

const DENIED_BASENAMES = new Set([
  'user_session.json',
  'user_profile_cache.json',
  'device_trials.json',
  'ai_config.json',
  'user_license.json',
  '.env',
]);

const DENIED_SEGMENTS = new Set(['.ssh', '.git']);

function normalizeForCompare(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.replace(/\//g, '\\').toLowerCase() : resolved;
}

function isUnderDirectory(targetNorm: string, dirPath: string): boolean {
  if (!dirPath) return false;
  const dirNorm = normalizeForCompare(dirPath);
  const sep = process.platform === 'win32' ? '\\' : path.sep;
  const cleanDir = dirNorm.endsWith(sep) ? dirNorm : dirNorm + sep;
  return targetNorm === dirNorm || targetNorm.startsWith(cleanDir);
}

function resolveCanonicalPath(rawPath: string): string {
  const fsSync = require('fs');
  const resolved = path.resolve(rawPath);
  try {
    if (fsSync.existsSync(resolved)) {
      return fsSync.realpathSync(resolved);
    }
    // Walk up to nearest existing parent to defeat symlink escape on write targets
    let cursor = path.dirname(resolved);
    const tail: string[] = [path.basename(resolved)];
    while (cursor && cursor !== path.dirname(cursor)) {
      if (fsSync.existsSync(cursor)) {
        const realParent = fsSync.realpathSync(cursor);
        return path.join(realParent, ...tail.reverse());
      }
      tail.push(path.basename(cursor));
      cursor = path.dirname(cursor);
    }
  } catch {}
  return resolved;
}

function isDeniedPathCandidate(candidate: string): boolean {
  const norm = normalizeForCompare(candidate);
  const base = path.basename(norm);
  if (DENIED_BASENAMES.has(base) || base.startsWith('.env.')) {
    return true;
  }
  const sep = process.platform === 'win32' ? '\\' : '/';
  const segments = norm.split(sep).filter(Boolean);
  for (const seg of segments) {
    if (DENIED_SEGMENTS.has(seg)) return true;
  }

  const deniedRoots: string[] = [];
  try {
    deniedRoots.push(app.getPath('userData'));
  } catch {}
  if (process.resourcesPath) {
    deniedRoots.push(process.resourcesPath);
  }
  if (process.platform === 'win32') {
    const winDir = process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows';
    deniedRoots.push(path.join(winDir, 'System32'));
    deniedRoots.push(path.join(winDir, 'SysWOW64'));
    if (process.env.APPDATA) {
      deniedRoots.push(path.join(process.env.APPDATA, 'OfficeX'));
      deniedRoots.push(path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'));
    }
    deniedRoots.push(path.join(os.homedir(), 'AppData', 'Roaming', 'OfficeX'));
    if (process.env.ProgramData) {
      deniedRoots.push(path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'StartUp'));
    }
  }

  for (const root of deniedRoots) {
    if (isUnderDirectory(norm, root)) return true;
  }
  return false;
}

function getStandardAllowedDirs(): string[] {
  const dirs: string[] = [os.tmpdir()];
  const keys: Array<'desktop' | 'documents' | 'downloads' | 'pictures' | 'temp'> = [
    'desktop', 'documents', 'downloads', 'pictures', 'temp',
  ];
  for (const key of keys) {
    try {
      const p = app.getPath(key);
      if (p) dirs.push(p);
    } catch {}
  }
  return dirs;
}

function authorizePath(filePath: string | null | undefined): void {
  if (!filePath || typeof filePath !== 'string' || filePath.includes('\0')) return;
  try {
    const resolved = path.resolve(filePath);
    const canonical = resolveCanonicalPath(resolved);
    if (isDeniedPathCandidate(resolved) || isDeniedPathCandidate(canonical)) return;
    authorizedPaths.add(normalizeForCompare(resolved));
    authorizedPaths.add(normalizeForCompare(canonical));
  } catch {}
}

function isPathAllowed(rawPath: string | null | undefined): boolean {
  if (!rawPath || typeof rawPath !== 'string' || rawPath.includes('\0')) return false;
  try {
    const resolved = path.resolve(rawPath);
    const canonical = resolveCanonicalPath(resolved);
    if (isDeniedPathCandidate(resolved) || isDeniedPathCandidate(canonical)) {
      return false;
    }

    const normResolved = normalizeForCompare(resolved);
    const normCanonical = normalizeForCompare(canonical);

    if (authorizedPaths.has(normResolved) || authorizedPaths.has(normCanonical)) {
      return true;
    }

    const allowedDirs = getStandardAllowedDirs();
    for (const dir of allowedDirs) {
      if (isUnderDirectory(normResolved, dir) && isUnderDirectory(normCanonical, dir)) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

// Helper: parse --app= and target file from argv
function parseTargetApp(args: string[]): { targetApp: string | null; targetFile: string | null } {
  let targetApp: string | null = null;
  let targetFile: string | null = null;

  for (let i = 1; i < args.length; i++) {
    const rawArg = args[i];
    if (!rawArg) continue;
    const arg = rawArg.replace(/^"|"$/g, '').trim();

    if (arg.startsWith('--app=')) {
      targetApp = arg.split('=')[1]?.toLowerCase() || null;
    } else if (arg === '--word') {
      targetApp = 'word';
    } else if (arg === '--excel') {
      targetApp = 'excel';
    } else if (arg === '--powerpoint' || arg === '--ppt') {
      targetApp = 'powerpoint';
    } else if (arg === '--ai') {
      targetApp = 'ai';
    } else if (!arg.startsWith('-') && !arg.startsWith('/')) {
      const ext = arg.split('.').pop()?.toLowerCase();
      if (['docx', 'doc', 'dotx', 'rtf', 'odt', 'txt', 'md', 'oxdoc', 'pdf'].includes(ext || '')) {
        if (!targetApp) targetApp = 'word';
        targetFile = arg;
      } else if (['xlsx', 'xls', 'csv', 'tsv', 'ods', 'xltx', 'xlsm'].includes(ext || '')) {
        if (!targetApp) targetApp = 'excel';
        targetFile = arg;
      } else if (['pptx', 'ppt', 'potx', 'odp'].includes(ext || '')) {
        if (!targetApp) targetApp = 'powerpoint';
        targetFile = arg;
      } else if (targetApp && (arg.includes('\\') || arg.includes('/') || arg.includes('.'))) {
        targetFile = arg;
      }
    }
  }
  return { targetApp, targetFile };
}


function resolveAppUrl(appId: string): string {
  const { app: _electronApp } = require('electron');
  const { pathToFileURL } = require('url');
  const fs = require('fs');

  // 0. Hot-patched OTA apps in userData (ONLY if OTA version > installed base version)
  try {
    const userData = _electronApp.getPath('userData');
    const otaDir = path.join(userData, 'ota-apps');
    const otaVersionFile = path.join(userData, 'ota-version.json');
    const baseVersion = _electronApp.getVersion() || '1.0.0';
    let otaIsNewer = false;
    if (fs.existsSync(otaVersionFile)) {
      const otaInfo = JSON.parse(fs.readFileSync(otaVersionFile, 'utf-8'));
      if (otaInfo?.version && compareSemver(String(otaInfo.version), baseVersion) > 0) {
        otaIsNewer = true;
      }
    }
    if (otaIsNewer) {
      const otaCandidates = [
        path.join(otaDir, appId, 'dist', 'index.html'),
        path.join(otaDir, appId, 'dist', 'renderer', 'index.html'),
      ];
      for (const p of otaCandidates) {
        if (fs.existsSync(p)) return pathToFileURL(p).href;
      }
    }
  } catch {}

  // 1. Packaged environment (.exe)
  if (_electronApp.isPackaged) {
    const packagedCandidates = [
      path.join(process.resourcesPath, appId, 'dist', 'index.html'),
      path.join(process.resourcesPath, appId, 'dist', 'renderer', 'index.html'),
      path.join(process.resourcesPath, 'apps', appId, 'dist', 'renderer', 'index.html'),
    ];
    for (const p of packagedCandidates) {
      if (fs.existsSync(p)) return pathToFileURL(p).href;
    }
  }

  // 2. Dev / unpackaged environment — check if built renderer dist file exists
  const _wsRoot = path.join(_electronApp.getAppPath(), '..', '..');
  const localCandidates = [
    path.join(_wsRoot, 'apps', appId, 'dist', 'renderer', 'index.html'),
    path.join(_wsRoot, 'apps', appId, 'dist', 'index.html'),
    path.join(_electronApp.getAppPath(), '..', appId, 'dist', 'renderer', 'index.html'),
    path.join(_electronApp.getAppPath(), '..', appId, 'dist', 'index.html'),
  ];
  for (const p of localCandidates) {
    if (fs.existsSync(p)) {
      return pathToFileURL(p).href;
    }
  }

  // 3. Fallback to Vite dev server ports
  const appMap: Record<string, string> = {
    launcher:      'http://localhost:5175',
    word:          'http://localhost:5181',
    excel:         'http://localhost:5182',
    powerpoint:    'http://localhost:5183',
    ai:            'http://localhost:5190',
    settings:      'http://localhost:5180',
    updater:       'http://localhost:5184',
    'recovery-ui': 'http://localhost:5185',
  };
  return appMap[appId] || 'http://localhost:5175';
}


interface SharedPreferences {
  language: 'en' | 'vi' | 'zh' | 'ja' | 'ko' | 'fr' | 'de' | 'es';
  theme: 'light' | 'dark' | 'system';
  accent: string;
  compact: boolean;
  animations: boolean;
  fontSize: 'small' | 'medium' | 'large';
  autoSave: boolean;
  autoSaveInterval: number;
  spellCheck: boolean;
  notif: {
    updates: boolean;
    reminders: boolean;
    aiTips: boolean;
    sound: boolean;
    desktop?: boolean;
  };
  privacy: {
    analytics: boolean;
    crash: boolean;
  };
}

const DEFAULT_SHARED_PREFERENCES: SharedPreferences = {
  language: 'vi',
  theme: 'dark',
  accent: '#3b82f6',
  compact: false,
  animations: true,
  fontSize: 'medium',
  autoSave: true,
  autoSaveInterval: 60,
  spellCheck: true,
  notif: {
    updates: true,
    reminders: true,
    aiTips: true,
    sound: true,
  },
  privacy: {
    analytics: false,
    crash: true,
  },
};

const VALID_PREF_LANGUAGES = new Set<SharedPreferences['language']>([
  'en', 'vi', 'zh', 'ja', 'ko', 'fr', 'de', 'es',
]);
const VALID_PREF_THEMES = new Set<SharedPreferences['theme']>(['light', 'dark', 'system']);
const VALID_PREF_FONT_SIZES = new Set<SharedPreferences['fontSize']>(['small', 'medium', 'large']);
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function getPreferencesFile(): string {
  const { app: _electronApp } = require('electron');
  return path.join(_electronApp.getPath('userData'), 'preferences.json');
}

function mergeSharedPreferences(base: SharedPreferences, patch: any): SharedPreferences {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return base;
  }
  const next: SharedPreferences = {
    ...base,
    notif: { ...base.notif },
    privacy: { ...base.privacy },
  };

  if (typeof patch.language === 'string' && VALID_PREF_LANGUAGES.has(patch.language as any)) {
    next.language = patch.language as SharedPreferences['language'];
  }
  if (typeof patch.theme === 'string' && VALID_PREF_THEMES.has(patch.theme as any)) {
    next.theme = patch.theme as SharedPreferences['theme'];
  }
  if (typeof patch.accent === 'string' && HEX_COLOR_RE.test(patch.accent.trim())) {
    next.accent = patch.accent.trim();
  }
  if (typeof patch.compact === 'boolean') next.compact = patch.compact;
  if (typeof patch.animations === 'boolean') next.animations = patch.animations;
  if (typeof patch.fontSize === 'string' && VALID_PREF_FONT_SIZES.has(patch.fontSize as any)) {
    next.fontSize = patch.fontSize as SharedPreferences['fontSize'];
  }
  if (typeof patch.autoSave === 'boolean') next.autoSave = patch.autoSave;
  if (typeof patch.autoSaveInterval === 'number' && Number.isFinite(patch.autoSaveInterval)) {
    next.autoSaveInterval = Math.min(3600, Math.max(1, Math.round(patch.autoSaveInterval)));
  }
  if (typeof patch.spellCheck === 'boolean') next.spellCheck = patch.spellCheck;

  if (patch.notif && typeof patch.notif === 'object' && !Array.isArray(patch.notif)) {
    if (typeof patch.notif.updates === 'boolean') next.notif.updates = patch.notif.updates;
    if (typeof patch.notif.reminders === 'boolean') next.notif.reminders = patch.notif.reminders;
    if (typeof patch.notif.aiTips === 'boolean') next.notif.aiTips = patch.notif.aiTips;
    if (typeof patch.notif.sound === 'boolean') next.notif.sound = patch.notif.sound;
    if (typeof patch.notif.desktop === 'boolean') next.notif.desktop = patch.notif.desktop;
  }

  if (patch.privacy && typeof patch.privacy === 'object' && !Array.isArray(patch.privacy)) {
    if (typeof patch.privacy.analytics === 'boolean') next.privacy.analytics = patch.privacy.analytics;
    if (typeof patch.privacy.crash === 'boolean') next.privacy.crash = patch.privacy.crash;
  }

  return next;
}

function readSharedPreferences(): SharedPreferences {
  const fs = require('fs');
  try {
    const file = getPreferencesFile();
    if (!fs.existsSync(file)) {
      return {
        ...DEFAULT_SHARED_PREFERENCES,
        notif: { ...DEFAULT_SHARED_PREFERENCES.notif },
        privacy: { ...DEFAULT_SHARED_PREFERENCES.privacy },
      };
    }
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw);
    return mergeSharedPreferences(
      {
        ...DEFAULT_SHARED_PREFERENCES,
        notif: { ...DEFAULT_SHARED_PREFERENCES.notif },
        privacy: { ...DEFAULT_SHARED_PREFERENCES.privacy },
      },
      parsed,
    );
  } catch (err) {
    console.warn('[Preferences] Read failed, using defaults:', err);
    return {
      ...DEFAULT_SHARED_PREFERENCES,
      notif: { ...DEFAULT_SHARED_PREFERENCES.notif },
      privacy: { ...DEFAULT_SHARED_PREFERENCES.privacy },
    };
  }
}

let preferencesWriteChain: Promise<void> = Promise.resolve();

function writeSharedPreferencesAtomic(prefs: SharedPreferences): Promise<void> {
  const fsPromises = require('fs').promises;
  const run = async (): Promise<void> => {
    const file = getPreferencesFile();
    const dir = path.dirname(file);
    await fsPromises.mkdir(dir, { recursive: true });
    const tmpFile = `${file}.tmp.${process.pid}.${crypto.randomUUID()}`;
    const content = JSON.stringify(prefs, null, 2);
    await fsPromises.writeFile(tmpFile, content, 'utf-8');

    const MAX_RETRIES = 3;
    const BACKOFF_MS = [50, 100, 200];
    let lastErr: any = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        await fsPromises.rename(tmpFile, file);
        return;
      } catch (err: any) {
        lastErr = err;
        const code = err?.code;
        if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, BACKOFF_MS[attempt] ?? 200));
          continue;
        }
        break;
      }
    }

    try { await fsPromises.unlink(tmpFile); } catch {}
    throw lastErr || new Error('Failed to atomically write preferences.json');
  };

  const next = preferencesWriteChain.then(run, run);
  preferencesWriteChain = next.then(() => undefined, () => undefined);
  return next;
}

function broadcastSharedPreferences(prefs: SharedPreferences): void {
  try {
    const { BrowserWindow } = require('electron');
    BrowserWindow.getAllWindows().forEach((win: any) => {
      if (!win.isDestroyed()) {
        win.webContents.send('preferences:changed', prefs);
      }
    });
  } catch {}
}

// ── PDF Unicode Decoding Helpers ─────────────────────────────────────────────
function decodeUtf16BeBuffer(buf: Buffer): string {
  if (buf.length < 2) return '';
  const evenLen = buf.length - (buf.length % 2);
  const copy = Buffer.from(buf.subarray(0, evenLen));
  copy.swap16();
  return copy.toString('utf16le');
}

function hexToUtf16BeString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 0 ? clean : `${clean}0`;
  const raw = Buffer.from(padded, 'hex');
  if (raw.length >= 2) {
    if (raw[0] === 0xfe && raw[1] === 0xff) {
      return decodeUtf16BeBuffer(raw.subarray(2));
    }
    if (raw.length % 2 === 0) {
      return decodeUtf16BeBuffer(raw);
    }
  }
  return raw.toString('latin1');
}

function parseToUnicodeCMap(cmapText: string, target: Map<string, string>): void {
  // beginbfchar ... endbfchar
  const bfcharBlocks = cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const block of bfcharBlocks) {
    const pairs = block[1].matchAll(/<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>/g);
    for (const pair of pairs) {
      const src = pair[1].replace(/\s+/g, '').toUpperCase();
      const dst = hexToUtf16BeString(pair[2]);
      if (src && dst) target.set(src, dst);
    }
  }

  // beginbfrange ... endbfrange
  const bfrangeBlocks = cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const block of bfrangeBlocks) {
    const body = block[1];
    // Form 1: <start> <end> <dstStart>
    const rangeRe = /<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>/g;
    let m: RegExpExecArray | null;
    while ((m = rangeRe.exec(body)) !== null) {
      const startHex = m[1].replace(/\s+/g, '').toUpperCase();
      const endHex = m[2].replace(/\s+/g, '').toUpperCase();
      const dstHex = m[3].replace(/\s+/g, '').toUpperCase();
      const start = parseInt(startHex, 16);
      const end = parseInt(endHex, 16);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 4096) continue;
      const dstBuf = Buffer.from(dstHex.length % 2 === 0 ? dstHex : `${dstHex}0`, 'hex');
      const srcLen = startHex.length;
      if (dstBuf.length === 2 || dstBuf.length === 4) {
        const lastIdx = dstBuf.length - 2;
        const baseUnit = dstBuf.readUInt16BE(lastIdx);
        for (let code = start; code <= end; code++) {
          const outBuf = Buffer.from(dstBuf);
          const nextUnit = baseUnit + (code - start);
          if (nextUnit > 0xffff) break;
          outBuf.writeUInt16BE(nextUnit, lastIdx);
          target.set(code.toString(16).toUpperCase().padStart(srcLen, '0'), decodeUtf16BeBuffer(outBuf));
        }
      }
    }

    // Form 2: <start> <end> [<dst1> <dst2> ...]
    const arrRangeRe = /<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>\s*\[([\s\S]*?)\]/g;
    while ((m = arrRangeRe.exec(body)) !== null) {
      const startHex = m[1].replace(/\s+/g, '').toUpperCase();
      const endHex = m[2].replace(/\s+/g, '').toUpperCase();
      const start = parseInt(startHex, 16);
      const end = parseInt(endHex, 16);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 4096) continue;
      const srcLen = startHex.length;
      const dstItems = [...m[3].matchAll(/<([0-9A-Fa-f\s]+)>/g)];
      for (let i = 0; i < dstItems.length && start + i <= end; i++) {
        const dst = hexToUtf16BeString(dstItems[i][1]);
        if (dst) {
          target.set((start + i).toString(16).toUpperCase().padStart(srcLen, '0'), dst);
        }
      }
    }
  }
}

function decodePdfHexString(rawHex: string, cmap: Map<string, string>): string {
  const clean = rawHex.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  const padded = clean.length % 2 === 0 ? clean : `${clean}0`;

  // 1. Explicit UTF-16BE BOM (<FEFF...>)
  if (padded.startsWith('FEFF')) {
    const raw = Buffer.from(padded.slice(4), 'hex');
    return decodeUtf16BeBuffer(raw);
  }

  // 2. Explicit UTF-8 BOM (<EFBBBF...>)
  if (padded.startsWith('EFBBBF')) {
    return Buffer.from(padded.slice(6), 'hex').toString('utf-8');
  }

  // 3. ToUnicode CMap lookup (try 2-byte CID keys first, then 1-byte)
  if (cmap.size > 0) {
    let mapped = '';
    let hitCount = 0;
    let totalUnits = 0;
    if (padded.length % 4 === 0) {
      for (let i = 0; i < padded.length; i += 4) {
        const key = padded.slice(i, i + 4);
        totalUnits++;
        const ch = cmap.get(key);
        if (ch !== undefined) {
          mapped += ch;
          hitCount++;
        } else {
          const code = parseInt(key, 16);
          mapped += code >= 0x20 ? String.fromCharCode(code) : '';
        }
      }
      if (hitCount > 0 && hitCount >= totalUnits * 0.5) return mapped;
    }

    mapped = '';
    hitCount = 0;
    totalUnits = 0;
    for (let i = 0; i < padded.length; i += 2) {
      const key = padded.slice(i, i + 2);
      totalUnits++;
      const ch = cmap.get(key);
      if (ch !== undefined) {
        mapped += ch;
        hitCount++;
      } else {
        mapped += String.fromCharCode(parseInt(key, 16));
      }
    }
    if (hitCount > 0 && hitCount >= totalUnits * 0.5) return mapped;
  }

  // 4. Heuristic UTF-16BE without BOM (common for Vietnamese Unicode ranges 0x00xx, 0x01xx, 0x1Exx)
  const buf = Buffer.from(padded, 'hex');
  if (buf.length >= 4 && buf.length % 2 === 0) {
    let unicodeHighBytes = 0;
    const pairs = buf.length / 2;
    for (let i = 0; i < buf.length; i += 2) {
      const hi = buf[i];
      if (hi === 0x00 || hi === 0x01 || hi === 0x1e || hi === 0x1f || hi === 0x20) {
        unicodeHighBytes++;
      }
    }
    if (unicodeHighBytes / pairs >= 0.7) {
      return decodeUtf16BeBuffer(buf);
    }
  }

  return buf.toString('latin1');
}

function unescapePdfLiteralBytes(raw: string): Buffer {
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') { bytes.push(0x0a); i++; }
      else if (next === 'r') { bytes.push(0x0d); i++; }
      else if (next === 't') { bytes.push(0x09); i++; }
      else if (next === 'b') { bytes.push(0x08); i++; }
      else if (next === 'f') { bytes.push(0x0c); i++; }
      else if (next === '(') { bytes.push(0x28); i++; }
      else if (next === ')') { bytes.push(0x29); i++; }
      else if (next === '\\') { bytes.push(0x5c); i++; }
      else if (next === '\r') {
        i++;
        if (i + 1 < raw.length && raw[i + 1] === '\n') i++;
      } else if (next === '\n') {
        i++;
      } else if (next >= '0' && next <= '7') {
        let oct = next;
        let step = 1;
        if (i + 2 < raw.length && raw[i + 2] >= '0' && raw[i + 2] <= '7') {
          oct += raw[i + 2];
          step++;
          if (i + 3 < raw.length && raw[i + 3] >= '0' && raw[i + 3] <= '7') {
            oct += raw[i + 3];
            step++;
          }
        }
        bytes.push(parseInt(oct, 8) & 0xff);
        i += step;
      } else {
        bytes.push(raw.charCodeAt(i + 1) & 0xff);
        i++;
      }
    } else {
      bytes.push(raw.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

function decodePdfLiteralString(raw: string): string {
  const buf = unescapePdfLiteralBytes(raw);
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return decodeUtf16BeBuffer(buf.subarray(2));
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf-8');
  }
  // Never apply CID ToUnicode CMap to plain literal (...) strings
  return buf.toString('latin1');
}

function isPdfDelimiterChar(ch: string | undefined): boolean {
  if (!ch) return true;
  return /[\s(\[<>/%]/.test(ch);
}

function readBalancedPdfLiteral(src: string, openIdx: number): { content: string; endIdx: number } {
  let depth = 1;
  let i = openIdx + 1;
  const len = src.length;
  while (i < len && depth > 0) {
    if (src[i] === '\\') {
      i += 2;
      continue;
    }
    if (src[i] === '(') depth++;
    else if (src[i] === ')') depth--;
    i++;
  }
  const content = src.slice(openIdx + 1, depth === 0 ? i - 1 : i);
  return { content, endIdx: i };
}

function readPdfHexToken(src: string, openIdx: number): { content: string; endIdx: number } | null {
  if (src[openIdx + 1] === '<') return null;
  const closeIdx = src.indexOf('>', openIdx + 1);
  if (closeIdx === -1) return null;
  const content = src.slice(openIdx + 1, closeIdx);
  if (!/^[0-9A-Fa-f\s]*$/.test(content)) return null;
  return { content, endIdx: closeIdx + 1 };
}

function readPdfArrayContent(src: string, openIdx: number): { content: string; endIdx: number } | null {
  let i = openIdx + 1;
  const len = src.length;
  while (i < len) {
    const ch = src[i];
    if (ch === '(') {
      i = readBalancedPdfLiteral(src, i).endIdx;
    } else if (ch === ']') {
      return { content: src.slice(openIdx + 1, i), endIdx: i + 1 };
    } else {
      i++;
    }
  }
  return null;
}

function matchPdfTextOperator(src: string, startIdx: number): { op: string; endIdx: number } | null {
  let i = startIdx;
  const len = src.length;
  while (i < len && /\s/.test(src[i])) i++;
  if (i >= len) return null;

  for (const op of ['TJ', 'Tj', "'", '"']) {
    if (src.startsWith(op, i) && isPdfDelimiterChar(src[i + op.length])) {
      return { op, endIdx: i + op.length };
    }
  }
  return null;
}

function extractPdfStringsFromOperand(operand: string, cmap: Map<string, string>): string {
  const parts: string[] = [];
  let i = 0;
  const len = operand.length;
  while (i < len) {
    const ch = operand[i];
    if (ch === '(') {
      const lit = readBalancedPdfLiteral(operand, i);
      const decoded = decodePdfLiteralString(lit.content);
      if (decoded) parts.push(decoded);
      i = lit.endIdx;
    } else if (ch === '<' && operand[i + 1] !== '<') {
      const closeIdx = operand.indexOf('>', i + 1);
      if (closeIdx === -1) break;
      const rawHex = operand.slice(i + 1, closeIdx);
      const decoded = decodePdfHexString(rawHex, cmap);
      if (decoded) parts.push(decoded);
      i = closeIdx + 1;
    } else if (ch === '-' || (ch >= '0' && ch <= '9')) {
      const start = i;
      i++;
      while (i < len && (operand[i] === '.' || (operand[i] >= '0' && operand[i] <= '9'))) i++;
      const num = parseFloat(operand.slice(start, i));
      if (Number.isFinite(num) && num < -150) {
        parts.push(' ');
      }
    } else {
      i++;
    }
  }
  return parts.join('');
}

function extractPdfStreamTextParts(stream: string, cmap: Map<string, string>): string[] {
  const parts: string[] = [];
  let i = 0;
  const len = stream.length;
  while (i < len) {
    const ch = stream[i];
    if (ch === '%') {
      // Skip PDF comment to end of line
      while (i < len && stream[i] !== '\n' && stream[i] !== '\r') i++;
      continue;
    }
    if (ch === '[') {
      const arr = readPdfArrayContent(stream, i);
      if (arr) {
        const opMatch = matchPdfTextOperator(stream, arr.endIdx);
        if (opMatch && opMatch.op === 'TJ') {
          const decoded = extractPdfStringsFromOperand(arr.content, cmap);
          if (decoded && decoded.trim()) parts.push(decoded);
          i = opMatch.endIdx;
          continue;
        }
        i = arr.endIdx;
        continue;
      }
    } else if (ch === '(') {
      const lit = readBalancedPdfLiteral(stream, i);
      const opMatch = matchPdfTextOperator(stream, lit.endIdx);
      if (opMatch && (opMatch.op === 'Tj' || opMatch.op === "'" || opMatch.op === '"')) {
        const decoded = decodePdfLiteralString(lit.content);
        if (decoded && decoded.trim()) parts.push(decoded);
        i = opMatch.endIdx;
        continue;
      }
      i = lit.endIdx;
      continue;
    } else if (ch === '<' && stream[i + 1] !== '<') {
      const hex = readPdfHexToken(stream, i);
      if (hex) {
        const opMatch = matchPdfTextOperator(stream, hex.endIdx);
        if (opMatch && (opMatch.op === 'Tj' || opMatch.op === "'" || opMatch.op === '"')) {
          const decoded = decodePdfHexString(hex.content, cmap);
          if (decoded && decoded.trim()) parts.push(decoded);
          i = opMatch.endIdx;
          continue;
        }
        i = hex.endIdx;
        continue;
      }
    }
    i++;
  }
  return parts;
}

interface RecentDocumentEntry {
  id: string;
  title: string;
  filePath: string;
  app: 'word' | 'excel' | 'powerpoint';
  sizeBytes: number;
  size: string;
  openedAt: number;
}

const MAX_RECENT_DOCUMENTS = 25;

function detectDocumentApp(filePath: string): 'word' | 'excel' | 'powerpoint' | null {
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  if (['docx', 'doc', 'dotx', 'rtf', 'odt', 'txt', 'md', 'oxdoc', 'pdf'].includes(ext)) return 'word';
  if (['xlsx', 'xls', 'csv', 'tsv', 'ods', 'xltx', 'xlsm'].includes(ext)) return 'excel';
  if (['pptx', 'ppt', 'potx', 'odp'].includes(ext)) return 'powerpoint';
  return null;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getRecentDocumentsFile(): string {
  const { app: _electronApp } = require('electron');
  return path.join(_electronApp.getPath('userData'), 'recent-documents.json');
}

function readRecentDocuments(): RecentDocumentEntry[] {
  const fs = require('fs');
  try {
    const file = getRecentDocumentsFile();
    if (!fs.existsSync(file)) return [];
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter((d: any) => d && typeof d.filePath === 'string' && typeof d.title === 'string');
    for (const d of valid) {
      authorizePath(d.filePath);
    }
    return valid;
  } catch {
    return [];
  }
}

function writeRecentDocuments(items: RecentDocumentEntry[]): void {
  const fs = require('fs');
  try {
    const file = getRecentDocumentsFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(items.slice(0, MAX_RECENT_DOCUMENTS), null, 2), 'utf-8');
    const { BrowserWindow } = require('electron');
    BrowserWindow.getAllWindows().forEach((win: any) => {
      if (!win.isDestroyed()) win.webContents.send('recent-documents:changed');
    });
  } catch (err) {
    console.warn('[RecentDocuments] Write failed:', err);
  }
}

function recordRecentDocument(filePath: string, explicitApp?: string): void {
  if (!filePath || typeof filePath !== 'string') return;
  const fs = require('fs');
  try {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) return;
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) return;

    const { app: _electronApp } = require('electron');
    const userDataLower = _electronApp.getPath('userData').toLowerCase();
    const resolvedLower = resolved.toLowerCase();
    if (resolvedLower.startsWith(userDataLower)) return;

    const detected = (explicitApp === 'word' || explicitApp === 'excel' || explicitApp === 'powerpoint')
      ? explicitApp
      : detectDocumentApp(resolved);
    if (!detected) return;

    authorizePath(resolved);
    const existing = readRecentDocuments().filter((d) => d.filePath.toLowerCase() !== resolvedLower);
    const entry: RecentDocumentEntry = {
      id: resolvedLower,
      title: path.basename(resolved),
      filePath: resolved,
      app: detected,
      sizeBytes: stat.size,
      size: formatFileSize(stat.size),
      openedAt: Date.now(),
    };
    writeRecentDocuments([entry, ...existing]);
  } catch (err) {
    console.warn('[RecentDocuments] Record failed:', err);
  }
}

async function openApp(appId: string, filePath?: string) {
  const { app: _electronApp } = require('electron');
  const _wsRoot = _electronApp.isPackaged
    ? process.resourcesPath
    : path.join(_electronApp.getAppPath(), '..', '..');
  const licenseService = new LicenseService(_wsRoot);
  const status = await licenseService.getStatus();
  if (!status.isLoggedIn || !status.canAccessApps) {
    console.warn(`[LicenseLock] Blocked launching ${appId} - user not logged in or no active license.`);
    const isLoggedInNoLicense = status.isLoggedIn && !status.canAccessApps;
    const targetQuery = isLoggedInNoLicense ? 'requirePurchase=true' : 'requireAuth=true';
    try {
      const { dialog, BrowserWindow } = require('electron');
      const msg = isLoggedInNoLicense
        ? `Tài khoản ${status.user?.email || ''} hiện chưa có bản quyền hoạt động (hoặc đã hết hạn).\n\nVui lòng xem bảng giá và mua gói bản quyền trên Talos Office để mở ${appId.toUpperCase()}!`
        : `Bạn chưa đăng nhập hoặc bản quyền Talos Office đã hết hạn.\n\nVui lòng đăng nhập (hoặc tiếp tục với Google) trên Talos Office để sử dụng ${appId.toUpperCase()}!`;

      const res = await dialog.showMessageBox({
        type: 'warning',
        title: isLoggedInNoLicense ? 'Talos Office - Yêu cầu Mua Bản Quyền' : 'Talos Office - Yêu cầu Đăng nhập & Bản quyền',
        message: msg,
        buttons: [isLoggedInNoLicense ? 'Xem bảng giá & Mua gói' : 'Mở Talos Office để Đăng nhập', 'Đóng'],
        defaultId: 0,
        cancelId: 1,
      });
      if (res.response === 0) {
        openLauncher(targetQuery);
      } else if (BrowserWindow.getAllWindows().length === 0) {
        _electronApp.quit();
      }
    } catch {
      openLauncher(targetQuery);
    }
    return;
  }

  if (filePath) {
    authorizePath(filePath);
    recordRecentDocument(filePath, appId);
  }

  const baseUrl = resolveAppUrl(appId);
  const finalUrl = filePath ? `${baseUrl}?file=${encodeURIComponent(filePath)}` : baseUrl;
  const factory = ServiceContainer.resolve<WindowFactory>(WindowFactory);
  return factory.create({
    type: 'document',
    url: finalUrl,
    documentPath: filePath,
    width: 1280, 
    height: 800,
  });
}

function openLauncher(query?: string) {
  const baseUrl = resolveAppUrl('launcher');
  const launcherUrl = query ? `${baseUrl}?${query}` : baseUrl;
  const factory = ServiceContainer.resolve<WindowFactory>(WindowFactory);
  return factory.create({ type: 'launcher', url: launcherUrl, width: 1050, height: 720, frame: true });
}



// ─────────────────────────────────────────────────────────────────────────────
// Phase: Bootstrap — Register all dependencies into the DI container
// ─────────────────────────────────────────────────────────────────────────────
ServiceContainer.registerSingleton(StartupOrchestrator, StartupOrchestrator);
ServiceContainer.registerSingleton(ShutdownManager, ShutdownManager);
ServiceContainer.registerSingleton(AppLifecycleService, AppLifecycleService);
ServiceContainer.registerSingleton(WindowRegistry, WindowRegistry);
ServiceContainer.registerSingleton(WindowFactory, WindowFactory);
ServiceContainer.registerSingleton(IpcRouter, IpcRouter);

// Core Services
ServiceContainer.registerSingleton(FileService, FileService);
ServiceContainer.registerSingleton(DocumentLoader, DocumentLoader);

// Platform Services
ServiceContainer.registerSingleton(DialogService, DialogService);
ServiceContainer.registerSingleton(ClipboardService, ClipboardService);
ServiceContainer.registerSingleton(NotificationService, NotificationService);

// Application Services
ServiceContainer.registerSingleton(VersionManager, VersionManager);
ServiceContainer.registerSingleton(DownloadManager, DownloadManager);
ServiceContainer.registerSingleton(UpdateService, UpdateService);
ServiceContainer.registerSingleton(RecoveryManager, RecoveryManager);
ServiceContainer.registerSingleton(ApiGatewayService, ApiGatewayService);
ServiceContainer.registerSingleton(ApiIpcHandler, ApiIpcHandler);
ServiceContainer.registerSingleton(ILogger as any, ConsoleLogger);

// ─────────────────────────────────────────────────────────────────────────────
// Resolve entry-point services
// ─────────────────────────────────────────────────────────────────────────────
const lifecycle = ServiceContainer.resolve<AppLifecycleService>(AppLifecycleService);
const orchestrator = lifecycle.getOrchestrator();
const shutdownManager = lifecycle.getShutdownManager();

// Handle secondary instance launch (e.g. user clicks Word shortcut when Launcher is already open)
lifecycle.onSecondInstance((commandLine) => {
  console.log('[SecondInstance] Received command line:', commandLine);
  const { targetApp, targetFile } = parseTargetApp(commandLine);
  if (targetApp && ['word', 'excel', 'powerpoint', 'ai'].includes(targetApp)) {
    console.log(`[SecondInstance] Opening Standalone Application: ${targetApp.toUpperCase()} (File: ${targetFile || 'None'})...`);
    void openApp(targetApp, targetFile || undefined).catch((error) => console.error('[SecondInstance] Could not open app:', error));
  } else {
    console.log('[SecondInstance] Focusing Launcher...');
    openLauncher();
  }
});
const ipcRouter = ServiceContainer.resolve<IpcRouter>(IpcRouter);
const windowFactory = ServiceContainer.resolve<WindowFactory>(WindowFactory);
const recoveryManager = ServiceContainer.resolve<RecoveryManager>(RecoveryManager);
const updateService = ServiceContainer.resolve<UpdateService>(UpdateService);
const notificationService = ServiceContainer.resolve<NotificationService>(NotificationService);
const dialogService = ServiceContainer.resolve<DialogService>(DialogService);
const clipboardService = ServiceContainer.resolve<ClipboardService>(ClipboardService);
const apiGatewayService = ServiceContainer.resolve<ApiGatewayService>(ApiGatewayService);
const apiIpcHandler = ServiceContainer.resolve<ApiIpcHandler>(ApiIpcHandler);

// ─────────────────────────────────────────────────────────────────────────────
// Register Shutdown Phase Handlers
// These run during controlled shutdown (before-quit)
// ─────────────────────────────────────────────────────────────────────────────
shutdownManager.registerPhase(ShutdownPhase.DataSave, async () => {
  // Mark a clean shutdown so RecoveryManager knows there was no crash
  recoveryManager.clearCrashState();
  console.log('[Shutdown:DataSave] Crash state cleared — clean exit recorded.');
});

shutdownManager.registerPhase(ShutdownPhase.BackgroundStop, async () => {
  // Cancel any ongoing background work (future: cancel deferred orchestrator tasks)
  console.log('[Shutdown:BackgroundStop] Background tasks signalled to stop.');
}, /* nonCritical */ true);

shutdownManager.registerPhase(ShutdownPhase.WindowClose, async () => {
  const { BrowserWindow } = require('electron');
  const windows = BrowserWindow.getAllWindows();
  console.log(`[Shutdown:WindowClose] Closing ${windows.length} window(s)...`);
  // Destroy windows gracefully — we override close prevention during shutdown
  for (const win of windows) {
    if (!win.isDestroyed()) {
      win.webContents.send('shutdown-initiated'); // Notify renderer
      win.destroy();
    }
  }
}, /* nonCritical */ true);

shutdownManager.registerPhase(ShutdownPhase.LogFlush, async () => {
  console.log('[Shutdown:LogFlush] Flushing logs... Done.');
  // Future: flush to file logger
}, /* nonCritical */ true);

shutdownManager.registerPhase(ShutdownPhase.RuntimeDispose, async () => {
  // Stop IPC router so no new messages are processed
  ipcRouter.stop?.();
  console.log('[Shutdown:RuntimeDispose] IPC Router stopped. Runtime disposed.');
}, /* nonCritical */ true);

// Emergency-save handler: write recovery info on uncontrolled exit
shutdownManager.registerPhase(ShutdownPhase.DataSave, async () => {
  // This is also registered so it runs during emergencyShutdown()
  // The RecoveryManager already persists state on simulate-crash,
  // so here we just log the emergency event.
  console.warn('[Shutdown:DataSave:Emergency] Emergency data save complete.');
});

// ─────────────────────────────────────────────────────────────────────────────
// Listen to startup & shutdown events — forward to Renderer via IPC
// ─────────────────────────────────────────────────────────────────────────────
orchestrator.onStatus((event: any) => {
  try {
    const { BrowserWindow } = require('electron');
    BrowserWindow.getAllWindows().forEach((win: any) => {
      if (!win.isDestroyed()) win.webContents.send('startup-status', event);
    });
  } catch { /* Electron not yet initialized */ }
});

shutdownManager.onStatus((event: any) => {
  console.log(`[Shutdown Event] phase=${event.phase} status=${event.status} duration=${event.duration ?? '-'}ms`);
});

// ─────────────────────────────────────────────────────────────────────────────
// Main Bootstrap
// ─────────────────────────────────────────────────────────────────────────────
lifecycle.bootstrap(async () => {
  // ── Phase: Services ────────────────────────────────────────────────────────
  await orchestrator.run([
    {
      phase: StartupPhase.Services,
      task: async () => {
        try {
          applyPendingOtaSync(app.getPath('userData'));
        } catch (otaErr) {
          console.warn('[OTA] Startup pending apply skipped:', otaErr);
        }
        ipcRouter.start();
        apiIpcHandler.registerHandlers();

        const { ipcMain } = require('electron');
        const registerBoth = (channel: string, handler: (payload?: any) => Promise<any> | any) => {
          ipcRouter.register(channel, handler);
          try {
            ipcMain.removeHandler(channel);
            ipcMain.handle(channel, async (_event: any, ...args: any[]) => {
              const payload = args.length === 1 ? args[0] : (args.length === 0 ? undefined : args);
              return await handler(payload);
            });
          } catch {}
        };

        // ── Cross-app Shared Preferences IPC Handlers ─────────────────────────
        registerBoth('preferences:get', async () => {
          return readSharedPreferences();
        });

        registerBoth('preferences:set', async (patch: any) => {
          const current = readSharedPreferences();
          const next = mergeSharedPreferences(current, patch);
          await writeSharedPreferencesAtomic(next);
          broadcastSharedPreferences(next);
          return next;
        });

        // Window & App management
        registerBoth('open-settings', async () => {
          windowFactory.create({ type: 'settings', url: resolveAppUrl('settings'), width: 800, height: 600 });
          return true;
        });

        registerBoth('launch-app', async (payload: unknown) => {
          const licenseStatus = await licenseService.getStatus();
          if (!licenseStatus.isLoggedIn) {
            notificationService.show('Yêu cầu Đăng nhập', 'Vui lòng đăng nhập tài khoản để sử dụng ứng dụng!');
            return { success: false, requireAuth: true, message: 'Vui lòng đăng nhập để mở ứng dụng!' };
          }
          if (!licenseStatus.canAccessApps) {
            notificationService.show('Yêu cầu Mua Bản Quyền', 'Tài khoản chưa có bản quyền hoạt động. Vui lòng chọn gói để mở khóa ứng dụng!');
            return {
              success: false,
              requirePurchase: true,
              isUnlicensed: Boolean(licenseStatus.isUnlicensed),
              isPending: Boolean(licenseStatus.isPendingApproval),
              isExpired: Boolean(licenseStatus.isExpired),
              message: 'Tài khoản chưa có bản quyền hoạt động. Vui lòng mua gói bản quyền!',
            };
          }

          const ALLOWED_LAUNCH_APPS = new Set(['word', 'excel', 'powerpoint', 'ai', 'launcher', 'settings', 'updater', 'recovery-ui']);
          const appId = typeof payload === 'string' ? payload : (payload as any)?.appId;
          if (typeof appId !== 'string' || !ALLOWED_LAUNCH_APPS.has(appId)) {
            return { success: false, message: 'Ứng dụng không hợp lệ.' };
          }
          const documentPath = typeof payload === 'object' ? (payload as any)?.filePath : undefined;
          const templateId = typeof payload === 'object' ? (payload as any)?.template : undefined;
          if (documentPath) {
            recordRecentDocument(documentPath, appId);
          }
          const baseUrl = resolveAppUrl(appId as string);
          const qp: string[] = [];
          if (documentPath) qp.push(`file=${encodeURIComponent(documentPath)}`);
          if (templateId && typeof templateId === 'string') qp.push(`template=${encodeURIComponent(templateId)}`);
          const finalUrl = qp.length > 0 ? `${baseUrl}?${qp.join('&')}` : baseUrl;
          windowFactory.create({ 
            type: 'document', 
            url: finalUrl, 
            documentPath,
            width: 1280, 
            height: 800 
          });
          return true;
        });

        // ── App Manager & Windows Control Panel Integration Handlers ─────────
        // Smart workspace root resolution:
        // - DEV mode:       app.getAppPath() = apps/desktop  →  go 2 levels up = OfficeX
        // - PACKAGED (.exe): process.resourcesPath contains extraResources
        const { app: electronApp } = require('electron');
        const isPackaged = electronApp.isPackaged;
        const workspaceRoot = isPackaged
          ? process.resourcesPath
          : path.join(electronApp.getAppPath(), '..', '..');
        console.log(`[AppManager] mode=${isPackaged ? 'packaged' : 'dev'} workspaceRoot=${workspaceRoot}`);
        const installerService = new WindowsAppInstallerService(workspaceRoot);

        const ALLOWED_MANAGED_APPS = new Set(['word', 'excel', 'powerpoint', 'ai', 'suite']);
        registerBoth('app-manager:install', async (payload: any) => {
          const appId = typeof payload === 'string' ? payload : (payload?.appId || payload?.id);
          if (typeof appId !== 'string' || !ALLOWED_MANAGED_APPS.has(appId)) {
            return { success: false, message: 'Mã ứng dụng không hợp lệ.' };
          }
          const lic = await licenseService.getStatus();
          if (!lic.isLoggedIn || (!lic.canAccessApps && !lic.isAdmin)) {
            return { success: false, message: 'Vui lòng đăng nhập và có bản quyền hợp lệ để cài đặt ứng dụng.' };
          }
          console.log('[IPC:AppManager] Installing app:', appId);
          const result = await installerService.installApp(appId);
          if (result.success) {
            notificationService.show('Cài đặt thành công', `Ứng dụng ${appId.toUpperCase()} đã được đăng ký vào Windows Control Panel & Desktop!`);
          }
          return result;
        });

        registerBoth('app-manager:uninstall', async (payload: any) => {
          const appId = typeof payload === 'string' ? payload : (payload?.appId || payload?.id);
          if (typeof appId !== 'string' || !ALLOWED_MANAGED_APPS.has(appId)) {
            return { success: false, message: 'Mã ứng dụng không hợp lệ.' };
          }
          console.log('[IPC:AppManager] Uninstalling app:', appId);
          const result = await installerService.uninstallApp(appId);
          if (result.success) {
            notificationService.show('Gỡ cài đặt thành công', `Đã gỡ ${appId.toUpperCase()} khỏi Windows Control Panel.`);
          }
          return result;
        });

        registerBoth('app-manager:getStatus', async () => {
          return await installerService.getAllAppsStatus();
        });

        registerBoth('app-manager:openControlPanel', async () => {
          console.log('[IPC:AppManager] Opening Windows Control Panel (appwiz.cpl)...');
          await installerService.openControlPanel();
          return true;
        });

        registerBoth('app-manager:downloadInstaller', async (payload: any) => {
          const appId = typeof payload === 'string' ? payload : (payload?.appId || payload?.id);
          const appDef = WORKPLACE_APPS[appId];
          if (!appDef) return { success: false, message: 'Ứng dụng không tồn tại' };
          const files = installerService.generateStandaloneInstallerFiles(appDef);
          return { success: true, message: `Đã tạo bộ cài đặt tại: ${files.installerBat}`, files };
        });

        // ── License, User Auth & Subscription IPC Handlers ───────────────────
        const licenseService = new LicenseService(workspaceRoot);
        const broadcastLicenseChanged = () => {
          try {
            const { BrowserWindow } = require('electron');
            BrowserWindow.getAllWindows().forEach((win: any) => {
              if (!win.isDestroyed()) win.webContents.send('license:changed');
            });
          } catch {}
        };

        registerBoth('license:getStatus', async () => {
          return await licenseService.getStatus();
        });

        registerBoth('license:getPlans', async () => {
          return SUBSCRIPTION_PLANS;
        });

        registerBoth('license:register', async (payload: any) => {
          const result = await licenseService.register(payload);
          if (result.success) {
            notificationService.show('Đăng ký thành công', result.message);
            broadcastLicenseChanged();
          }
          return result;
        });

        registerBoth('license:login', async (payload: any) => {
          const myEpoch = apiGatewayService.bumpAuthEpoch();
          const result = await licenseService.login(payload?.email, payload?.password);
          if (result.success) {
            notificationService.show('Đăng nhập thành công', result.message);
            broadcastLicenseChanged();
            // Best-effort sync Cloud API JWT session without blocking offline desktop login
            if (payload?.email && payload?.password && myEpoch === apiGatewayService.getAuthEpoch()) {
              apiGatewayService.api.auth
                .login(String(payload.email).trim(), String(payload.password))
                .then((res: any) => {
                  if (myEpoch !== apiGatewayService.getAuthEpoch()) return;
                  const data = res && typeof res === 'object' && 'data' in res ? res.data : res;
                  if (data?.accessToken && data?.refreshToken) {
                    apiGatewayService.setTokensIfEpoch(data.accessToken, data.refreshToken, myEpoch);
                  }
                })
                .catch(() => {});
            }
          }
          return result;
        });

        registerBoth('license:loginWithGoogle', async () => {
          try {
            const oauthCfg = await licenseService.resolveGoogleOAuthConfig();
            if (!oauthCfg) {
              return {
                success: false,
                message: 'Chưa cấu hình Google OAuth Client ID. Vui lòng kiểm tra .env hoặc MongoDB SystemConfig.google_oauth_config.',
              };
            }
            const { shell } = require('electron');
            const profile = await signInWithGoogleLoopback(oauthCfg, async (url: string) => {
              await shell.openExternal(url);
            });
            const result = await licenseService.loginWithGoogle(profile);
            if (result.success) {
              notificationService.show('Đăng nhập Google thành công', result.message);
              broadcastLicenseChanged();
            }
            return result;
          } catch (err: any) {
            console.error('[GoogleOAuth Error]', err);
            return { success: false, message: err?.message || 'Đăng nhập Google thất bại.' };
          }
        });

        registerBoth('license:createPaymentRequest', async (payload: any) => {
          const planId = typeof payload === 'string' ? payload : payload?.planId;
          return await licenseService.createPaymentRequest(planId);
        });

        registerBoth('license:confirmPaymentSent', async (payload: any) => {
          const requestId = typeof payload === 'string' ? payload : payload?.requestId;
          const result = await licenseService.confirmPaymentSent(requestId);
          if (result.success) {
            notificationService.show('Đã gửi yêu cầu duyệt', result.message);
          }
          return result;
        });

        registerBoth('license:admin:getPaymentRequests', async () => {
          return await licenseService.getPaymentRequests();
        });

        registerBoth('license:admin:approvePaymentRequest', async (payload: any) => {
          const requestId = typeof payload === 'string' ? payload : payload?.requestId;
          const result = await licenseService.approvePaymentRequest(requestId);
          if (result.success) {
            notificationService.show('Đã duyệt thanh toán', result.message);
            broadcastLicenseChanged();
          }
          return result;
        });

        registerBoth('license:admin:rejectPaymentRequest', async (payload: any) => {
          const requestId = typeof payload === 'string' ? payload : payload?.requestId;
          return await licenseService.rejectPaymentRequest(requestId);
        });

        registerBoth('license:upgrade', async (payload: any) => {
          const planId = typeof payload === 'string' ? payload : payload?.planId;
          const result = await licenseService.upgradePlan(planId);
          if (result.success) {
            notificationService.show('Gia hạn thành công', result.message);
            broadcastLicenseChanged();
          }
          return result;
        });

        registerBoth('license:logout', async () => {
          apiGatewayService.bumpAuthEpoch();
          const rt = apiGatewayService.getRefreshToken();
          if (rt) {
            apiGatewayService.api.auth.logout(rt).catch(() => {});
          }
          apiGatewayService.clearTokens();
          const result = await licenseService.logout();
          broadcastLicenseChanged();
          return result;
        });

        registerBoth('license:requestPasswordReset', async (payload: any) => {
          const email = typeof payload === 'string' ? payload : payload?.email;
          return await licenseService.requestPasswordReset(email);
        });

        registerBoth('license:resetPassword', async (payload: any) => {
          return await licenseService.resetPasswordWithCode(
            payload?.email,
            payload?.code,
            payload?.newPassword,
          );
        });

        // Account profile & password mutations (ipcMain.handle-only — excluded from invokeRaw)
        ipcMain.handle('license:updateProfile', async (_event: any, payload: any) => {
          const displayName = typeof payload === 'string' ? payload : payload?.displayName;
          const result = await licenseService.updateProfile(displayName);
          if (result.success) {
            broadcastLicenseChanged();
          }
          return result;
        });

        ipcMain.handle('license:changePassword', async (_event: any, payload: any) => {
          const currentPassword = typeof payload?.currentPassword === 'string' ? payload.currentPassword : '';
          const newPassword = typeof payload?.newPassword === 'string' ? payload.newPassword : '';
          return await licenseService.changePassword(currentPassword, newPassword);
        });

        // ── Central AI Config & External Ollama Proxy IPC Handlers ─────────
        const aiConfigService = new AiConfigService();
        const activeAiStreams = new Map<string, () => void>();
        const broadcastAiConfigChanged = () => {
          try {
            const { BrowserWindow } = require('electron');
            BrowserWindow.getAllWindows().forEach((win: any) => {
              if (!win.isDestroyed()) win.webContents.send('ai:configChanged');
            });
          } catch {}
        };

        registerBoth('ai:getConfig', async () => {
          const status = await licenseService.getStatus();
          return await aiConfigService.getConfig(Boolean(status?.isAdmin));
        });

        registerBoth('ai:saveConfig', async (payload: any) => {
          const status = await licenseService.getStatus();
          const result = await aiConfigService.saveConfig(
            payload || {},
            Boolean(status?.isAdmin),
            status?.user?.email
          );
          if (result.success) {
            broadcastAiConfigChanged();
          }
          return result;
        });

        registerBoth('ai:testExternal', async (payload: any) => {
          const status = await licenseService.getStatus();
          if (!status?.isAdmin) {
            return {
              reachable: false,
              externalReachable: false,
              isPrivateHost: true,
              latencyMs: 0,
              models: [],
              statusLabel: 'Không có quyền',
              message: 'Chỉ Admin mới được kiểm tra cấu hình AI!',
            };
          }
          const current = await aiConfigService.getRawConfig();
          const url = typeof payload?.url === 'string' ? payload.url : current.publicOllamaUrl;
          const token = typeof payload?.token === 'string' ? payload.token : current.accessToken;
          return await aiConfigService.testExternalOllama(url, token);
        });

        registerBoth('ai:testModel', async (payload: any) => {
          const status = await licenseService.getStatus();
          if (!status?.isAdmin) {
            return { reachable: false, externalReachable: false, latencyMs: 0, message: 'Chỉ Admin mới được test model!' };
          }
          const current = await aiConfigService.getRawConfig();
          const url = typeof payload?.url === 'string' ? payload.url : current.publicOllamaUrl;
          const token = typeof payload?.token === 'string' ? payload.token : current.accessToken;
          const model = typeof payload?.model === 'string' ? payload.model : current.models.word;
          return await aiConfigService.testExternalChat(url, token, model);
        });

        registerBoth('ai:chat', async (payload: any) => {
          return await aiConfigService.chat({
            appId: payload?.appId || 'ai',
            messages: Array.isArray(payload?.messages) ? payload.messages : [],
            model: payload?.model,
            temperature: payload?.temperature,
            maxTokens: payload?.maxTokens,
          });
        });

        ipcMain.handle('ai:streamStart', async (event: any, payload: any) => {
          const requestId = String(payload?.requestId || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
          const prevCancel = activeAiStreams.get(requestId);
          if (prevCancel) {
            try { prevCancel(); } catch {}
            activeAiStreams.delete(requestId);
          }
          const sender = event.sender;
          let onSenderDestroyed: (() => void) | null = null;
          const cleanupStream = () => {
            activeAiStreams.delete(requestId);
            if (onSenderDestroyed) {
              try { sender.removeListener('destroyed', onSenderDestroyed); } catch {}
              onSenderDestroyed = null;
            }
          };
          const cancelFn = aiConfigService.streamChat(
            {
              appId: payload?.appId || 'word',
              messages: Array.isArray(payload?.messages) ? payload.messages : [],
              model: payload?.model,
              temperature: payload?.temperature,
              maxTokens: payload?.maxTokens,
            },
            (token) => {
              try {
                if (!sender.isDestroyed()) sender.send('ai:streamData', { requestId, token });
              } catch {}
            },
            (fullText) => {
              cleanupStream();
              try {
                if (!sender.isDestroyed()) sender.send('ai:streamData', { requestId, done: true, fullText });
              } catch {}
            },
            (err) => {
              cleanupStream();
              try {
                if (!sender.isDestroyed()) sender.send('ai:streamData', { requestId, done: true, error: err.message });
              } catch {}
            }
          );
          onSenderDestroyed = () => {
            try { cancelFn(); } catch {}
            activeAiStreams.delete(requestId);
          };
          sender.once('destroyed', onSenderDestroyed);
          activeAiStreams.set(requestId, () => {
            try { cancelFn(); } catch {}
            cleanupStream();
          });
          return { requestId };
        });

        registerBoth('ai:streamCancel', async (payload: any) => {
          const requestId = typeof payload === 'string' ? payload : payload?.requestId;
          const fn = requestId ? activeAiStreams.get(requestId) : undefined;
          if (fn) {
            fn();
            activeAiStreams.delete(requestId);
          }
          return true;
        });

        // ── Admin Management IPC Handlers ────────────────────────────────────
        registerBoth('license:admin:getUsers', async () => {
          return licenseService.getAllUsers();
        });

        registerBoth('license:admin:approveUser', async (payload: any) => {
          const userId = typeof payload === 'string' ? payload : payload?.userId;
          const planId = payload?.planId;
          const result = await licenseService.approveUser(userId, planId);
          if (result.success) {
            notificationService.show('Đã phê duyệt người dùng', result.message);
            broadcastLicenseChanged();
          }
          return result;
        });

        registerBoth('license:admin:rejectUser', async (payload: any) => {
          const userId = typeof payload === 'string' ? payload : payload?.userId;
          const result = await licenseService.rejectUser(userId);
          if (result.success) {
            notificationService.show('Đã từ chối', result.message);
            broadcastLicenseChanged();
          }
          return result;
        });

        registerBoth('license:admin:blockUser', async (payload: any) => {
          const userId = typeof payload === 'string' ? payload : payload?.userId;
          const result = await licenseService.blockUser(userId);
          if (result.success) {
            notificationService.show('Đã khóa tài khoản', result.message);
            broadcastLicenseChanged();
          }
          return result;
        });

        registerBoth('license:admin:deleteUser', async (payload: any) => {
          const userId = typeof payload === 'string' ? payload : payload?.userId;
          const result = await licenseService.deleteUser(userId);
          if (result.success) broadcastLicenseChanged();
          return result;
        });

        registerBoth('license:admin:extendUser', async (payload: any) => {
          const userId = payload?.userId;
          const days = payload?.days || 30;
          const result = await licenseService.extendUserExpiry(userId, days);
          if (result.success) {
            notificationService.show('Gia hạn thành công', result.message);
            broadcastLicenseChanged();
          }
          return result;
        });

        registerBoth('license:checkAndEnforce', async () => {
          const result = await licenseService.checkAndEnforceExpiry(installerService);
          if (result.isExpired && result.autoUninstalled.length > 0) {
            notificationService.show(
              'Bản quyền hết hạn',
              `Tài khoản đã hết hạn. Đã tự động gỡ ${result.autoUninstalled.length} ứng dụng khỏi PC. Vui lòng gia hạn để tiếp tục sử dụng!`
            );
          }
          return result;
        });

        // ── Reinstall Support Handlers ────────────────────────────────────────
        registerBoth('license:canInstall', async () => {
          return await licenseService.canInstallApps();
        });

        registerBoth('license:resetInstallBlock', async (payload?: any) => {
          const userId = payload?.userId;
          const result = await licenseService.resetInstallBlock(userId);
          if (result.success) {
            notificationService.show('Đã mở khóa cài đặt', result.message);
          }
          return result;
        });

        registerBoth('auth:encryptSecret', async (payload?: any) => {
          try {
            const secret = typeof payload === 'string' ? payload : String(payload?.secret ?? '');
            const { safeStorage } = require('electron');
            if (safeStorage?.isEncryptionAvailable?.()) {
              return { encrypted: true, value: safeStorage.encryptString(secret).toString('base64') };
            }
          } catch {}
          return { encrypted: false, value: '' };
        });

        registerBoth('auth:decryptSecret', async (payload?: any) => {
          try {
            const cipher = typeof payload === 'string' ? payload : String(payload?.value ?? '');
            if (!cipher) return { decrypted: true, value: '' };
            const { safeStorage } = require('electron');
            if (safeStorage?.isEncryptionAvailable?.()) {
              return { decrypted: true, value: safeStorage.decryptString(Buffer.from(cipher, 'base64')) };
            }
          } catch {}
          return { decrypted: false, value: '' };
        });

        // ── App Reinstall Handler (uninstall + install in sequence) ──────────
        registerBoth('app-manager:reinstall', async (payload: any) => {
          const appId = typeof payload === 'string' ? payload : (payload?.appId || payload?.id);
          if (typeof appId !== 'string' || !ALLOWED_MANAGED_APPS.has(appId)) {
            return { success: false, message: 'Mã ứng dụng không hợp lệ.' };
          }
          const lic = await licenseService.getStatus();
          if (!lic.isLoggedIn || (!lic.canAccessApps && !lic.isAdmin)) {
            return { success: false, message: 'Vui lòng đăng nhập và có bản quyền hợp lệ để cài đặt lại ứng dụng.' };
          }
          console.log('[IPC:AppManager] Reinstalling app:', appId);
          const unRes = await installerService.uninstallApp(appId);
          if (!unRes?.success) {
            return { success: false, message: unRes?.message || 'Gỡ cài đặt cũ thất bại.' };
          }
          await new Promise((r) => setTimeout(r, 800));
          const result = await installerService.installApp(appId);
          if (result.success) {
            notificationService.show('Cài đặt lại thành công', `${appId.toUpperCase()} đã được cài đặt lại vào Windows!`);
          }
          return result;
        });

        // Run initial license expiry check on startup
        setTimeout(async () => {
          try {
            const res = await licenseService.checkAndEnforceExpiry(installerService);
            if (res.isExpired && res.autoUninstalled.length > 0) {
              notificationService.show(
                'Bản quyền hết hạn',
                `Đã tự động gỡ ${res.autoUninstalled.length} ứng dụng khỏi Windows do hết hạn bản quyền.`
              );
            }
          } catch (e) {
            console.error('[LicenseStartupCheck Error]', e);
          }
        }, 3000);

        // Graceful shutdown via IPC (from renderer's close button or menu)
        registerBoth('request-shutdown', async () => {
          console.log('[IPC] request-shutdown received — initiating graceful shutdown...');
          require('electron').app.quit(); // triggers before-quit → ShutdownManager
          return true;
        });

        // Window controls
        registerBoth('read-clipboard-image', async () => {
          const { clipboard } = require('electron');
          const img = clipboard.readImage();
          if (img && !img.isEmpty()) {
            return img.toDataURL();
          }
          
          const html = clipboard.readHTML();
          if (html) {
            const match = html.match(/<img[^>]+src="([^">]+)"/);
            if (match) {
              const src = match[1];
              if (src.startsWith('data:image/')) return src;
              return src; 
            }
          }
          return null;
        });

        // Read full clipboard: text + html + standalone image
        registerBoth('clipboard:read-all', async () => {
          const { clipboard } = require('electron');
          const text = clipboard.readText() || '';
          const html = clipboard.readHTML() || '';
          const imgNative = clipboard.readImage();
          const image = (imgNative && !imgNative.isEmpty()) ? imgNative.toDataURL() : null;
          return { text, html, image };
        });

        const resolveEventWindow = (event?: any) => {
          const { BrowserWindow } = require('electron');
          if (event?.sender) {
            const win = BrowserWindow.fromWebContents(event.sender);
            if (win && !win.isDestroyed()) return win;
          }
          return BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((w: any) => !w.isDestroyed()) || null;
        };

        const closeTargetWindow = (event?: any) => {
          const targetWin = resolveEventWindow(event);
          if (targetWin && !targetWin.isDestroyed()) {
            (targetWin as any).__forceClose = true;
            targetWin.close();
            setTimeout(() => {
              try {
                if (!targetWin.isDestroyed()) {
                  targetWin.destroy();
                }
              } catch {}
            }, 150);
          }
          return true;
        };

        ipcRouter.register('window-close', async () => closeTargetWindow());
        try {
          ipcMain.removeHandler('window-close');
          ipcMain.handle('window-close', async (event: any) => closeTargetWindow(event));
        } catch {}

        registerBoth('shell:openExternal', async (targetUrl: string) => {
          try {
            const parsed = new URL(String(targetUrl || ''));
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
            const { shell } = require('electron');
            await shell.openExternal(parsed.toString());
            return true;
          } catch {
            return false;
          }
        });

        ipcRouter.register('window-minimize', async () => {
          resolveEventWindow()?.minimize();
          return true;
        });
        try {
          ipcMain.removeHandler('window-minimize');
          ipcMain.handle('window-minimize', async (event: any) => {
            resolveEventWindow(event)?.minimize();
            return true;
          });
        } catch {}

        ipcRouter.register('window-maximize', async () => {
          const win = resolveEventWindow();
          if (win) {
            win.isMaximized() ? win.unmaximize() : win.maximize();
          }
          return true;
        });
        try {
          ipcMain.removeHandler('window-maximize');
          ipcMain.handle('window-maximize', async (event: any) => {
            const win = resolveEventWindow(event);
            if (win) {
              win.isMaximized() ? win.unmaximize() : win.maximize();
            }
            return true;
          });
        } catch {}

        // Printer IPC Handlers
        ipcRouter.register('dialog:getPrinters', async () => {
          const { BrowserWindow } = require('electron');
          const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
          if (win) {
            try {
              return await win.webContents.getPrintersAsync();
            } catch (err) {
              console.error('[GetPrinters Error]', err);
            }
          }
          return [];
        });

        ipcRouter.register('dialog:print', async (options?: any) => {
          const { BrowserWindow } = require('electron');
          const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
          if (!win) return false;

          try {
            const printers = await win.webContents.getPrintersAsync();
            const targetName = options?.printer || options?.deviceName;
            const matchedPrinter = printers.find((p: any) => p.name === targetName || p.displayName === targetName)
              || printers.find((p: any) => p.isDefault)
              || printers[0];

            const printOptions: any = {
              silent: false,
              printBackground: true,
              color: true,
              copies: Number(options?.copies) || 1,
              landscape: options?.orientation === 'landscape',
            };

            if (matchedPrinter && matchedPrinter.name) {
              printOptions.deviceName = matchedPrinter.name;
            }

            console.log('[Electron Print] Sending print job to device:', printOptions.deviceName || 'default');
            win.webContents.print(printOptions, (success: boolean, failureReason: string) => {
              console.log('[Electron Print Result]', success, failureReason);
              // Do not re-open the dialog when the user simply pressed Cancel.
              const reason = String(failureReason || '');
              if (!success && reason && !/cancel/i.test(reason) && !win.isDestroyed()) {
                console.log('[Electron Print Fallback] Retrying with default printer dialog...');
                win.webContents.print({ silent: false, printBackground: true });
              }
            });
            return true;
          } catch (err) {
            console.error('[Electron Print Exception]', err);
            if (!win.isDestroyed()) {
              win.webContents.print({ silent: false, printBackground: true });
            }
            return false;
          }
        });

        // Update
        registerBoth('update:getStatus', async () => {
          return await updateService.checkForUpdates();
        });

        registerBoth('update:setFeedUrl', async (payload: any) => {
          const lic = await licenseService.getStatus();
          if (!lic.isAdmin) {
            return { success: false, message: 'Chỉ Admin mới có quyền thay đổi Update Feed URL.', feedUrl: updateService.getFeedUrl() };
          }
          const url = typeof payload === 'string' ? payload : payload?.url;
          if (url && typeof url === 'string') {
            try {
              const parsed = new URL(url.trim());
              if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))) {
                return { success: false, message: 'Feed URL phải sử dụng HTTPS.', feedUrl: updateService.getFeedUrl() };
              }
              updateService.setFeedUrl(parsed.toString());
            } catch {
              return { success: false, message: 'Feed URL không hợp lệ.', feedUrl: updateService.getFeedUrl() };
            }
          }
          return { success: true, feedUrl: updateService.getFeedUrl() };
        });

        let updaterReadyResolve: (() => void) | null = null;
        let updateCheckInFlight = false;
        let lastUpdateProgress: any = null;
        let lastUpdaterWin: any = null;
        registerBoth('updater:ready', async () => {
          if (updaterReadyResolve) {
            const fn = updaterReadyResolve;
            updaterReadyResolve = null;
            fn();
          } else if (lastUpdateProgress && lastUpdaterWin && !lastUpdaterWin.isDestroyed()) {
            // Renderer mounted after the 1.5s fallback: replay the latest progress event.
            try { lastUpdaterWin.webContents.send('update-progress', lastUpdateProgress); } catch {}
          }
          return true;
        });

        registerBoth('check-update', async () => {
          if (updaterReadyResolve || updateCheckInFlight) {
            // Update check already launching or in-flight — just focus existing updater window
            if (lastUpdaterWin && !lastUpdaterWin.isDestroyed()) {
              try { lastUpdaterWin.focus(); } catch {}
            }
            return true;
          }
          updateCheckInFlight = true;
          const win = windowFactory.create({ type: 'updater', url: resolveAppUrl('updater'), width: 520, height: 440, frame: false });
          if (lastUpdaterWin && lastUpdaterWin.id === win.id && lastUpdateProgress) {
            try { if (!win.isDestroyed()) win.webContents.send('update-progress', lastUpdateProgress); } catch {}
          }
          const readyPromise = new Promise<void>((resolve) => {
            updaterReadyResolve = resolve;
            setTimeout(() => {
              if (updaterReadyResolve === resolve) {
                updaterReadyResolve = null;
                resolve();
              }
            }, 1500);
          });
          lastUpdaterWin = win;
          lastUpdateProgress = null;
          const sendProgress = (progressData: any) => {
            lastUpdateProgress = progressData;
            try {
              if (!win.isDestroyed()) win.webContents.send('update-progress', progressData);
              const { BrowserWindow } = require('electron');
              BrowserWindow.getAllWindows().forEach((w: any) => {
                if (!w.isDestroyed() && w.id !== win.id) {
                  w.webContents.send('update-progress', progressData);
                }
              });
            } catch {}
          };

          void readyPromise
            .then(() => updateService.checkAndDownload(sendProgress))
            .catch((err) => console.error('[UpdateCheck Error]', err))
            .finally(() => {
              updateCheckInFlight = false;
            });
          return true;
        });

        registerBoth('quit-and-install', async () => {
          updateService.quitAndInstall();
          return true;
        });

        // Recovery
        registerBoth('get-recovery-items', async () => recoveryManager.getRecoveryItems());

        registerBoth('resolve-recovery', async (payload: any) => {
          const action: 'recover' | 'discard' = (typeof payload === 'string' ? payload : payload?.action) === 'recover' ? 'recover' : 'discard';
          const items: any[] = action === 'recover' ? (recoveryManager.getRecoveryItems() || []) : [];
          recoveryManager.clearCrashState();
          const fsMod = require('fs');
          const pickApp = (name: string, fp: string): string | null => {
            const n = name.toLowerCase();
            if (n.includes('word')) return 'word';
            if (n.includes('excel')) return 'excel';
            if (n.includes('power')) return 'powerpoint';
            const ext = (fp.split('.').pop() || '').toLowerCase();
            if (['docx', 'doc', 'oxdoc', 'txt', 'rtf'].includes(ext)) return 'word';
            if (['xlsx', 'xls', 'csv'].includes(ext)) return 'excel';
            if (['pptx', 'ppt'].includes(ext)) return 'powerpoint';
            return null;
          };
          let reopened = 0;
          for (const item of items) {
            const fp = typeof item?.filePath === 'string' ? item.filePath : '';
            if (!fp || !fsMod.existsSync(fp)) continue;
            const appId = pickApp(String(item?.appName || ''), fp);
            if (!appId) continue;
            try { await openApp(appId, fp); reopened++; } catch (err) { console.error('[Recovery] reopen failed', fp, err); }
          }
          if (reopened === 0) openLauncher();
          return { success: true, action, reopened };
        });

        registerBoth('simulate-crash', async () => {
          console.log('[IPC] Simulating crash — saving recovery state and exiting...');
          const recent = readRecentDocuments().slice(0, 3);
          const appLabel = (a: string) => (a === 'excel' ? 'Excel' : a === 'powerpoint' ? 'PowerPoint' : 'Word');
          recoveryManager.setCrashState(recent.length > 0
            ? recent.map((d: any, i: number) => ({
                id: `sim-${i + 1}`,
                appName: appLabel(String(d.app || 'word')),
                fileName: d.title,
                filePath: d.filePath,
                timestamp: Number(d.openedAt) || Date.now() - (i + 1) * 60000,
              }))
            : [
                { id: 'sim-1', appName: 'Word',  fileName: 'Draft_Report.docx',  timestamp: Date.now() - 60000  },
                { id: 'sim-2', appName: 'Excel', fileName: 'Q4_Financials.xlsx', timestamp: Date.now() - 120000 },
              ]);
          require('electron').app.exit(0); // bypass ShutdownManager (simulate crash)
          return true;
        });

        // Platform Services
        registerBoth('show-dialog', async (opts: any) => {
          console.log('[IPC] show-dialog received:', opts);
          const title = (opts && typeof opts === 'object' && opts.title) || (typeof opts === 'string' ? opts : 'OfficeX Alert');
          const message = (opts && typeof opts === 'object' && opts.message) || (typeof opts === 'string' ? opts : 'OfficeX platform test dialog message.');
          await dialogService.showMessage(title, message);
          return true;
        });

        registerBoth('copy-clipboard', async (payload: any) => {
          console.log('[IPC] copy-clipboard received:', payload);
          const text = typeof payload === 'string' ? payload : (payload?.text || 'OfficeX diagnostic string ✓');
          clipboardService.writeText(text);
          return true;
        });

        registerBoth('show-notification', async (payload: any) => {
          console.log('[IPC] show-notification received:', payload);
          const title = (payload && typeof payload === 'object' && payload.title) || 'OfficeX';
          const body = (payload && typeof payload === 'object' && payload.body) || (typeof payload === 'string' ? payload : 'Test notification body from OfficeX!');
          notificationService.show(title, body);
          return true;
        });

        // ── File I/O & Native Dialog Handlers ─────────────────────────────
        const { dialog: electronDialog, BrowserWindow } = require('electron');
        const fsPromises = require('fs').promises;
        const fsSync = require('fs');

        ipcMain.handle('dialog:showSaveDialog', async (event: any, opts: any) => {
          const win = (event?.sender ? BrowserWindow.fromWebContents(event.sender) : null) || BrowserWindow.getFocusedWindow();
          const result = win ? await electronDialog.showSaveDialog(win, opts) : await electronDialog.showSaveDialog(opts);
          if (result && !result.canceled && result.filePath) {
            authorizePath(result.filePath);
          }
          return result;
        });

        ipcMain.handle('dialog:showOpenDialog', async (event: any, opts: any) => {
          const win = (event?.sender ? BrowserWindow.fromWebContents(event.sender) : null) || BrowserWindow.getFocusedWindow();
          const result = win ? await electronDialog.showOpenDialog(win, opts) : await electronDialog.showOpenDialog(opts);
          if (result && !result.canceled && Array.isArray(result.filePaths)) {
            for (const fp of result.filePaths) authorizePath(fp);
          }
          return result;
        });

        ipcMain.handle('dialog:getPrinters', async (event: any) => {
          const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
          if (win) {
            try {
              return await win.webContents.getPrintersAsync();
            } catch (err) {
              console.error('[GetPrinters Error]', err);
            }
          }
          return [];
        });

        ipcMain.handle('dialog:print', async (event: any, options?: any) => {
          const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
          if (!win) return false;

          try {
            const printers = await win.webContents.getPrintersAsync();
            const targetName = options?.printer || options?.deviceName;
            const matchedPrinter = printers.find((p: any) => p.name === targetName || p.displayName === targetName)
              || printers.find((p: any) => p.isDefault)
              || printers[0];

            const printOptions: any = {
              silent: false,
              printBackground: true,
              color: true,
              copies: Number(options?.copies) || 1,
              landscape: options?.orientation === 'landscape',
            };

            if (matchedPrinter && matchedPrinter.name) {
              printOptions.deviceName = matchedPrinter.name;
            }

            console.log('[Electron Print] Sending print job to device:', printOptions.deviceName || 'default');
            win.webContents.print(printOptions, (success: boolean, failureReason: string) => {
              console.log('[Electron Print Result]', success, failureReason);
              // Do not re-open the dialog when the user simply pressed Cancel.
              const reason = String(failureReason || '');
              if (!success && reason && !/cancel/i.test(reason) && !win.isDestroyed()) {
                console.log('[Electron Print Fallback] Retrying with default printer dialog...');
                win.webContents.print({ silent: false, printBackground: true });
              }
            });
            return true;
          } catch (err) {
            console.error('[Electron Print Exception]', err);
            if (!win.isDestroyed()) {
              win.webContents.print({ silent: false, printBackground: true });
            }
            return false;
          }
        });

        const handleReadFile = async (filePathOrOpts: any) => {
          const targetPath = typeof filePathOrOpts === 'string' ? filePathOrOpts : filePathOrOpts?.path;
          if (!targetPath) return '';
          if (!isPathAllowed(targetPath)) {
            console.warn('[PathGuard] Blocked fs:readFile:', targetPath);
            return '';
          }
          try {
            const buf = await fsPromises.readFile(targetPath);
            recordRecentDocument(targetPath);
            const ext = path.extname(targetPath).toLowerCase().replace('.', '');
            // 1. ZIP / OpenXML (.docx, .xlsx, .pptx): PK\x03\x04
            if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4B && buf[2] === 0x03 && buf[3] === 0x04) {
              const fileType = ['xlsx', 'xls', 'xltx', 'xlsm'].includes(ext) ? 'xlsx' : ['pptx', 'ppt', 'potx'].includes(ext) ? 'pptx' : 'docx';
              return { isBinary: true, base64: buf.toString('base64'), fileType, size: buf.length };
            }
            // 2. PDF: %PDF- (0x25, 0x50, 0x44, 0x46)
            if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
              return { isBinary: true, base64: buf.toString('base64'), fileType: 'pdf', size: buf.length };
            }
            // 3. Legacy Word 97-2003 .doc / Excel .xls: 0xD0, 0xCF, 0x11, 0xE0
            if (buf.length >= 4 && buf[0] === 0xD0 && buf[1] === 0xCF && buf[2] === 0x11 && buf[3] === 0xE0) {
              const str16 = buf.toString('utf16le');
              const chunks16 = str16.match(/[\p{L}\p{N}\p{P}\s]{4,}/gu) || [];
              const text16 = chunks16
                .map((c: string) => c.trim())
                .filter((c: string) => c.length >= 4 && !c.includes('\0') && !/^[\x00-\x1F]+$/.test(c))
                .join('\n');
              return {
                isBinary: true,
                base64: buf.toString('base64'),
                fileType: ext === 'xls' ? 'xls' : ext === 'ppt' ? 'ppt' : 'doc',
                text: text16,
                size: buf.length,
              };
            }
            // 4. Check for UTF-16 LE BOM (0xFF, 0xFE)
            if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) {
              return buf.subarray(2).toString('utf16le');
            }
            // 5. Check for UTF-8 BOM (0xEF, 0xBB, 0xBF)
            if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
              return buf.subarray(3).toString('utf-8');
            }
            // 6. Default: UTF-8 text (OfficeX JSON, .csv, .tsv, .txt, etc.)
            return buf.toString('utf-8');
          } catch (err) {
            console.error('[fs:readFile Error]', err);
            return '';
          }
        };

        registerBoth('pdf:extractText', async (filePathOrOpts: any) => {
          const targetPath = typeof filePathOrOpts === 'string' ? filePathOrOpts : filePathOrOpts?.path;
          if (!targetPath) return '';
          if (!isPathAllowed(targetPath)) {
            console.warn('[PathGuard] Blocked pdf:extractText:', targetPath);
            return '';
          }
          try {
            const buf = await fsPromises.readFile(targetPath);
            const zlib = require('zlib');
            const str = buf.toString('binary');
            const matches = [...str.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];
            const MAX_STREAM_OUT = 16 * 1024 * 1024;
            const decompressedStreams: string[] = [];

            for (const m of matches) {
              let decompressed: Buffer | null = null;
              const rawData = Buffer.from(m[1], 'binary');
              try {
                decompressed = zlib.inflateSync(rawData, { maxOutputLength: MAX_STREAM_OUT });
              } catch {
                try {
                  decompressed = zlib.inflateRawSync(rawData, { maxOutputLength: MAX_STREAM_OUT });
                } catch {
                  decompressed = rawData;
                }
              }
              if (decompressed) {
                decompressedStreams.push(decompressed.toString('latin1'));
              }
            }

            // Pass 1: Build merged ToUnicode CMap (<src> <dst> and bfrange) for hex CID strings
            const globalCmap = new Map<string, string>();
            for (const s of decompressedStreams) {
              if (s.includes('beginbfchar') || s.includes('beginbfrange')) {
                parseToUnicodeCMap(s, globalCmap);
              }
            }

            // Pass 2: Extract text using balanced-paren scanner & proper PDF operator delimiters
            const textParts: string[] = [];
            for (const s of decompressedStreams) {
              if (s.includes('begincmap') || s.includes('beginbfchar') || s.includes('beginbfrange')) {
                continue;
              }
              const parts = extractPdfStreamTextParts(s, globalCmap);
              if (parts.length > 0) textParts.push(...parts);
            }

            return textParts.join(' ').replace(/\s+/g, ' ').trim();
          } catch (e) {
            console.error('[pdf:extractText Error]', e);
            return '';
          }
        });

        ipcMain.handle('fs:readFile', async (_event: any, filePathOrOpts: any) => {
          return handleReadFile(filePathOrOpts);
        });

        const handleWriteFile = async (pathOrOpts: any, contentStr?: string) => {
          const targetPath = typeof pathOrOpts === 'string' ? pathOrOpts : pathOrOpts?.path;
          if (!targetPath) return false;
          if (!isPathAllowed(targetPath)) {
            console.warn('[PathGuard] Blocked fs:writeFile:', targetPath);
            return false;
          }
          try {
            await fsPromises.mkdir(path.dirname(path.resolve(targetPath)), { recursive: true });
            if (pathOrOpts && typeof pathOrOpts === 'object' && pathOrOpts.isBinary && pathOrOpts.base64) {
              const buffer = Buffer.from(pathOrOpts.base64, 'base64');
              await fsPromises.writeFile(targetPath, buffer);
              recordRecentDocument(targetPath);
              return true;
            }
            const targetContent = typeof pathOrOpts === 'string'
              ? (contentStr !== undefined ? contentStr : '')
              : (pathOrOpts?.content !== undefined ? pathOrOpts.content : (contentStr || ''));
            await fsPromises.writeFile(targetPath, targetContent, 'utf-8');
            recordRecentDocument(targetPath);
            return true;
          } catch (err) {
            console.error('[FS:writeFile Error]', err);
            return false;
          }
        };

        ipcMain.handle('fs:writeFile', async (_event: any, pathOrOpts: any, contentStr?: string) => {
          return handleWriteFile(pathOrOpts, contentStr);
        });

        ipcMain.handle('fs:exists', async (_event: any, filePath: string) => {
          if (!isPathAllowed(filePath)) {
            console.warn('[PathGuard] Blocked fs:exists:', filePath);
            return false;
          }
          return fsSync.existsSync(filePath);
        });

        registerBoth('pdf:exportHtml', async (payload: { html?: string; outputPath?: string; orientation?: 'portrait' | 'landscape'; pageSize?: string }) => {
          const html = typeof payload?.html === 'string' ? payload.html : '';
          if (!html) return { success: false, error: 'Missing HTML content' };
          if (payload?.outputPath && !isPathAllowed(payload.outputPath)) {
            console.warn('[PathGuard] Blocked pdf:exportHtml outputPath:', payload.outputPath);
            return { success: false, error: 'Output path is not allowed' };
          }
          const { BrowserWindow } = require('electron');
          const hiddenWin = new BrowserWindow({
            show: false,
            width: 900,
            height: 1200,
            webPreferences: {
              nodeIntegration: false,
              contextIsolation: true,
              sandbox: true,
              javascript: false,
            },
          });
          const tmpHtmlPath = path.join(app.getPath('temp'), `talos-pdf-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
          try {
            await fsPromises.writeFile(tmpHtmlPath, html, 'utf-8');
            await hiddenWin.loadFile(tmpHtmlPath);
            const pdfBuffer = await hiddenWin.webContents.printToPDF({
              printBackground: true,
              margins: { marginType: 'default' },
              pageSize: (payload?.pageSize as any) || 'A4',
              landscape: payload?.orientation === 'landscape',
            });
            if (payload?.outputPath) {
              await fsPromises.mkdir(path.dirname(path.resolve(payload.outputPath)), { recursive: true });
              await fsPromises.writeFile(payload.outputPath, pdfBuffer);
              recordRecentDocument(payload.outputPath);
              return { success: true, path: payload.outputPath };
            }
            return { success: true, base64: pdfBuffer.toString('base64') };
          } catch (err: any) {
            console.error('[pdf:exportHtml Error]', err);
            return { success: false, error: err?.message || String(err) };
          } finally {
            try { if (!hiddenWin.isDestroyed()) hiddenWin.destroy(); } catch {}
            try { await fsPromises.unlink(tmpHtmlPath); } catch {}
          }
        });

        registerBoth('recent-documents:list', async () => {
          return readRecentDocuments().map((item) => ({
            ...item,
            exists: fsSync.existsSync(item.filePath),
          }));
        });

        registerBoth('recent-documents:add', async (payload: any) => {
          const targetPath = typeof payload === 'string' ? payload : payload?.filePath;
          const appId = typeof payload === 'object' ? payload?.app : undefined;
          if (targetPath) recordRecentDocument(targetPath, appId);
          return readRecentDocuments();
        });

        registerBoth('recent-documents:remove', async (payload: any) => {
          const targetPath = typeof payload === 'string' ? payload : payload?.filePath;
          if (!targetPath) return readRecentDocuments();
          const targetLower = path.resolve(targetPath).toLowerCase();
          const next = readRecentDocuments().filter((d) => d.filePath.toLowerCase() !== targetLower && d.id !== targetPath);
          writeRecentDocuments(next);
          return next;
        });

        registerBoth('recent-documents:clear', async () => {
          writeRecentDocuments([]);
          return [];
        });

        registerBoth('shell:showItemInFolder', async (targetPath: string) => {
          if (!targetPath) return false;
          try {
            const { shell } = require('electron');
            shell.showItemInFolder(targetPath);
            return true;
          } catch {
            return false;
          }
        });

        registerBoth('app:getDesktopPath', async () => {
          try {
            return require('electron').app.getPath('desktop');
          } catch {
            return '';
          }
        });

        registerBoth('app:getUserFolders', async () => {
          try {
            const elApp = require('electron').app;
            const docs = elApp.getPath('documents');
            return {
              desktop: elApp.getPath('desktop'),
              documents: docs,
              downloads: elApp.getPath('downloads'),
              temp: os.tmpdir(),
              officex: path.join(docs, 'OfficeX'),
            };
          } catch {
            return null;
          }
        });

        // IPCRouter registrations
        ipcRouter.register('dialog:showSaveDialog', async (opts: any) => {
          const win = BrowserWindow.getFocusedWindow();
          const result = win ? await electronDialog.showSaveDialog(win, opts) : await electronDialog.showSaveDialog(opts);
          if (result && !result.canceled && result.filePath) {
            authorizePath(result.filePath);
          }
          return result;
        });

        ipcRouter.register('dialog:showOpenDialog', async (opts: any) => {
          const win = BrowserWindow.getFocusedWindow();
          const result = win ? await electronDialog.showOpenDialog(win, opts) : await electronDialog.showOpenDialog(opts);
          if (result && !result.canceled && Array.isArray(result.filePaths)) {
            for (const fp of result.filePaths) authorizePath(fp);
          }
          return result;
        });

        ipcRouter.register('fs:readFile', async (filePathOrOpts: any) => {
          return handleReadFile(filePathOrOpts);
        });

        ipcRouter.register('fs:writeFile', async (pathOrOpts: any, contentStr?: string) => {
          return handleWriteFile(pathOrOpts, contentStr);
        });
      },
    },

    // ── Phase: Recovery ──────────────────────────────────────────────────────
    {
      phase: StartupPhase.Recovery,
      task: async () => {
        if (recoveryManager.isCrashed()) {
          console.log('[Recovery] Crash detected! Launching Recovery Center...');
          windowFactory.create({ type: 'recovery', url: resolveAppUrl('recovery-ui'), width: 600, height: 500, frame: false });
          throw new Error('RECOVERY_MODE');
        }
      },
    },

    // ── Phase: Ready — Launch App or Launcher ──────────────────────────────
    {
      phase: StartupPhase.Ready,
      task: async () => {
        // Parse CLI arguments using shared helper
        const { targetApp, targetFile } = parseTargetApp(process.argv);

        // ── Mở app hoặc launcher ─────────────────────────────────────────────
        if (targetApp && ['word', 'excel', 'powerpoint', 'ai'].includes(targetApp)) {
          console.log(`[Ready] Opening Standalone Application: ${targetApp.toUpperCase()} (File: ${targetFile || 'None'})...`);
          await openApp(targetApp, targetFile || undefined);
        } else {
          console.log('[Ready] Opening Talos Office Hub...');
          openLauncher();
        }
      },
    },
  ]).catch((err: Error) => {
    if (err.message !== 'RECOVERY_MODE') {
      console.error('[Startup] Critical phase failed:', err);
    }
  });


  // ── Phase: Deferred ──────────────────────────────────────────────────────
  orchestrator.defer([
    {
      name: 'Silent Update Check',
      task: async () => {
        await new Promise((r) => setTimeout(r, 2000));
        const result = await updateService.checkForUpdates();
        const { BrowserWindow } = require('electron');
        const allWins = BrowserWindow.getAllWindows();

        const message = result?.hasUpdate
          ? `Có bản cập nhật mới: v${result.latestVersion}`
          : `Talos Office v${result?.currentVersion || '1.0.0'} đang ở bản mới nhất`;

        if (result?.hasUpdate) {
          notificationService.show(
            'Talos Office có bản cập nhật mới',
            `Phiên bản v${result.latestVersion} đã sẵn sàng. Bấm Cập nhật trong Launcher để nâng cấp không cần cài lại!`
          );
        }

        allWins.forEach((win: any) => {
          if (!win.isDestroyed()) {
            win.webContents.send('startup-status', { phase: 'Deferred', status: 'completed', message });
            if (result?.hasUpdate) {
              win.webContents.send('update-available', result);
            }
          }
        });
      },
    },
  ]);
});
