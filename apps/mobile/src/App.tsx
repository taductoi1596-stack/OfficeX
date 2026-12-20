import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Crown,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Home,
  LayoutGrid,
  LogOut,
  Presentation,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trash2,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { APP_VERSION, DEFAULT_SETTINGS, PlatformBridge } from './bridge/PlatformBridge';
import AiBottomSheet from './components/AiBottomSheet';
import AuthLicenseModal from './components/AuthLicenseModal';
import SettingsTab from './components/SettingsTab';
import TemplatesTab from './components/TemplatesTab';
import {
  buildExcelTemplateSheets,
  buildPptTemplateSlides,
  buildWordTemplateHtml,
} from './data/templatesCatalog';
import type {
  ActiveEditorState,
  AppKind,
  AppSettings,
  CloudDocumentRecord,
  ExcelSheetData,
  LicenseStatus,
  MobileVersionInfo,
  RecentDocument,
  SlideItem,
  TemplateItem,
} from './types';
import {
  importCsvToSheets,
  importDocxToHtml,
  importPptxToSlides,
  importXlsxToSheets,
} from './utils/ooxml';

const WordEditorMobile = lazy(() => import('./components/WordEditorMobile'));
const ExcelEditorMobile = lazy(() => import('./components/ExcelEditorMobile'));
const PowerPointEditorMobile = lazy(() => import('./components/PowerPointEditorMobile'));

type TabId = 'home' | 'templates' | 'open' | 'account' | 'settings';

function isNewerVersion(remote: string, current: string): boolean {
  const toNums = (v: string) =>
    String(v || '0')
      .replace(/^v/i, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const r = toNums(remote);
  const c = toNums(current);
  const len = Math.max(r.length, c.length);
  for (let i = 0; i < len; i++) {
    const rv = r[i] ?? 0;
    const cv = c[i] ?? 0;
    if (rv > cv) return true;
    if (rv < cv) return false;
  }
  return false;
}

function appKindToDocType(app: AppKind): 'WORD' | 'EXCEL' | 'POWERPOINT' {
  if (app === 'excel') return 'EXCEL';
  if (app === 'powerpoint') return 'POWERPOINT';
  return 'WORD';
}

function docTypeToAppKind(type: string): AppKind {
  if (type === 'EXCEL') return 'excel';
  if (type === 'POWERPOINT') return 'powerpoint';
  return 'word';
}

function extractCloudDraftContent(doc: CloudDocumentRecord): string {
  const c = doc.content;
  if (doc.type === 'WORD') {
    if (c && typeof c.html === 'string') return c.html;
    if (c && typeof c.text === 'string') {
      return `<p>${c.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;
    }
    return '<p></p>';
  }
  if (doc.type === 'EXCEL') {
    if (c && Array.isArray(c.sheets)) return JSON.stringify(c.sheets);
    return JSON.stringify(buildExcelTemplateSheets('e_blank'));
  }
  if (c && Array.isArray(c.slides)) return JSON.stringify(c.slides);
  return JSON.stringify(buildPptTemplateSlides('p_blank'));
}

export default function App() {
  const [tab, setTab] = useState<TabId>('home');
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [isOfflineLicense, setIsOfflineLicense] = useState(false);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [recentDocs, setRecentDocs] = useState<RecentDocument[]>([]);
  const [activeEditor, setActiveEditor] = useState<ActiveEditorState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiContext, setAiContext] = useState('');
  const [aiAppId, setAiAppId] = useState<'word' | 'excel' | 'powerpoint' | 'ai'>('ai');
  const [versionInfo, setVersionInfo] = useState<MobileVersionInfo | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [cloudDocs, setCloudDocs] = useState<CloudDocumentRecord[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const openFileRef = useRef<(name: string, buffer: ArrayBuffer) => Promise<void>>(async () => {});
  const editorBackHandlerRef = useRef<(() => void) | null>(null);
  const overlayBackHandlerRef = useRef<(() => void) | null>(null);
  const authReadyRef = useRef(false);
  const pendingIntentFileRef = useRef<{ name: string; buffer: ArrayBuffer } | null>(null);
  const licenseStatusRef = useRef<LicenseStatus | null>(null);
  licenseStatusRef.current = licenseStatus;

  // Apply theme & font size settings live on document root
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-font-size', settings.fontSize);
    if (Capacitor.isNativePlatform()) {
      StatusBar.setStyle({ style: settings.theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {});
      StatusBar.setBackgroundColor({ color: settings.theme === 'dark' ? '#090d16' : '#f1f5f9' }).catch(() => {});
    }
  }, [settings.theme, settings.fontSize]);

  // Drain any pending intent file once user logs in / obtains an active license
  useEffect(() => {
    if (!licenseStatus?.canAccessApps) return;
    const queued = pendingIntentFileRef.current;
    if (!queued) return;
    pendingIntentFileRef.current = null;
    openFileRef.current(queued.name, queued.buffer).catch((err: any) => {
      showToast(`Không mở được tệp: ${err?.message || err}`);
    });
  }, [licenseStatus?.canAccessApps]);

  const uiStateRef = useRef({
    authModalOpen: false,
    updateModalOpen: false,
    aiOpen: false,
    hasEditor: false,
    tab: 'home' as TabId,
  });
  uiStateRef.current = { authModalOpen, updateModalOpen, aiOpen, hasEditor: Boolean(activeEditor), tab };

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2800);
  };

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      SplashScreen.hide().catch(() => {});
    }

    let backSub: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('backButton', () => {
        const st = uiStateRef.current;
        if (st.updateModalOpen) {
          setUpdateModalOpen(false);
        } else if (st.authModalOpen) {
          setAuthModalOpen(false);
        } else if (st.aiOpen) {
          setAiOpen(false);
        } else if (st.hasEditor) {
          if (editorBackHandlerRef.current) {
            editorBackHandlerRef.current();
          } else {
            setActiveEditor(null);
          }
        } else if (overlayBackHandlerRef.current) {
          overlayBackHandlerRef.current();
        } else if (st.tab !== 'home') {
          setTab('home');
        } else {
          CapApp.minimizeApp().catch(() => {});
        }
      })
        .then((sub) => {
          backSub = sub;
        })
        .catch(() => {});
    }

    (async () => {
      const [online, recents, loadedSettings] = await Promise.all([
        PlatformBridge.shell.checkHealth(),
        PlatformBridge.files.getRecentDocs(),
        PlatformBridge.settings.get(),
      ]);
      setApiOnline(online);
      setRecentDocs(recents);
      setSettings(loadedSettings);

      const { accessToken } = await PlatformBridge.getTokens();
      if (accessToken) {
        try {
          const status = await PlatformBridge.license.getStatus();
          setLicenseStatus(status);
          setIsOfflineLicense(false);
        } catch (err: any) {
          if (err?.status === 401 || err?.status === 403) {
            await PlatformBridge.clearTokens();
            setLicenseStatus(null);
            setIsOfflineLicense(false);
          } else {
            // Network/offline/server error: fall back to cached license ONLY if still valid & unexpired
            const cached = await PlatformBridge.license.getCachedStatus();
            if (cached) {
              const evaluated = PlatformBridge.license.evaluateOfflineLicense(cached.status, cached.cachedAt);
              setLicenseStatus(evaluated.status);
              setIsOfflineLicense(evaluated.usable);
            }
          }
        }
      }

      PlatformBridge.shell
        .checkVersion()
        .then((info) => {
          setVersionInfo(info);
        })
        .catch(() => {});

      authReadyRef.current = true;
      const queued = pendingIntentFileRef.current;
      if (queued) {
        try {
          if (licenseStatusRef.current?.canAccessApps) {
            pendingIntentFileRef.current = null;
            await openFileRef.current(queued.name, queued.buffer);
          }
        } catch (err: any) {
          pendingIntentFileRef.current = null;
          showToast(`Không mở được tệp: ${err?.message || err}`);
        }
      }
    })();

    const handleNativeFile = async (raw: string) => {
      try {
        const payload = JSON.parse(raw) as { name?: string; base64?: string; error?: string };
        if (payload?.error) {
          showToast(payload.error);
          return;
        }
        if (!payload?.name || !payload?.base64) return;
        const bin = atob(payload.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        if (!authReadyRef.current) {
          pendingIntentFileRef.current = { name: payload.name, buffer: bytes.buffer };
          return;
        }
        await openFileRef.current(payload.name, bytes.buffer);
      } catch (err: any) {
        showToast(`Không mở được tệp: ${err?.message || err}`);
      }
    };

    window.__onTalosOpenFileIntent = handleNativeFile;
    try {
      const pending = window.TalosNative?.getPendingIntentFile?.();
      if (pending) handleNativeFile(pending);
    } catch {
      // ignore
    }

    return () => {
      delete window.__onTalosOpenFileIntent;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      backSub?.remove().catch(() => {});
    };
  }, []);

  const handleChangeSettings = async (next: AppSettings) => {
    setSettings(next);
    await PlatformBridge.settings.save(next);
  };

  const handleClearDrafts = async () => {
    await PlatformBridge.files.clearAllDrafts();
    setRecentDocs([]);
  };

  const requireLicense = (actionLabel: string): boolean => {
    if (licenseStatus?.canAccessApps) return true;
    setAuthReason(
      licenseStatus?.isLoggedIn
        ? `Tài khoản chưa có bản quyền để mở "${actionLabel}". Vui lòng chọn gói bản quyền & quét VietQR bên dưới.`
        : `Vui lòng đăng nhập để sử dụng "${actionLabel}".`,
    );
    setAuthModalOpen(true);
    return false;
  };

  const openBlankApp = (app: AppKind) => {
    const label = app === 'word' ? 'Word' : app === 'excel' ? 'Excel' : 'PowerPoint';
    if (!requireLicense(label)) return;
    const id = `doc_${Date.now()}`;
    if (app === 'word') {
      setActiveEditor({
        app: 'word',
        docId: id,
        title: 'Tài liệu mới',
        fileName: 'Tai_lieu_moi.docx',
        wordHtml: buildWordTemplateHtml('w_blank'),
      });
    } else if (app === 'excel') {
      setActiveEditor({
        app: 'excel',
        docId: id,
        title: 'Bảng tính mới',
        fileName: 'Bang_tinh_moi.xlsx',
        excelSheets: buildExcelTemplateSheets('e_blank'),
      });
    } else {
      setActiveEditor({
        app: 'powerpoint',
        docId: id,
        title: 'Bài thuyết trình mới',
        fileName: 'Thuyet_trinh_moi.pptx',
        pptSlides: buildPptTemplateSlides('p_blank'),
      });
    }
  };

  const openTemplate = (tpl: TemplateItem) => {
    if (!requireLicense(tpl.title)) return;
    const id = `doc_${Date.now()}`;
    if (tpl.app === 'word') {
      setActiveEditor({
        app: 'word',
        docId: id,
        title: tpl.title,
        fileName: `${tpl.title}.docx`,
        templateId: tpl.id,
        wordHtml: buildWordTemplateHtml(tpl.id),
      });
    } else if (tpl.app === 'excel') {
      setActiveEditor({
        app: 'excel',
        docId: id,
        title: tpl.title,
        fileName: `${tpl.title}.xlsx`,
        templateId: tpl.id,
        excelSheets: buildExcelTemplateSheets(tpl.id),
      });
    } else {
      setActiveEditor({
        app: 'powerpoint',
        docId: id,
        title: tpl.title,
        fileName: `${tpl.title}.pptx`,
        templateId: tpl.id,
        pptSlides: buildPptTemplateSlides(tpl.id),
      });
    }
  };

  const openRecent = async (doc: RecentDocument) => {
    if (!requireLicense(doc.title)) return;
    const raw = await PlatformBridge.files.loadJsonDoc(doc.id);
    if (!raw) {
      showToast('Không tìm thấy dữ liệu bản nháp.');
      return;
    }
    try {
      if (doc.app === 'word') {
        setActiveEditor({ app: 'word', docId: doc.id, title: doc.title, fileName: doc.fileName, wordHtml: raw });
      } else if (doc.app === 'excel') {
        setActiveEditor({
          app: 'excel',
          docId: doc.id,
          title: doc.title,
          fileName: doc.fileName,
          excelSheets: JSON.parse(raw) as ExcelSheetData[],
        });
      } else {
        setActiveEditor({
          app: 'powerpoint',
          docId: doc.id,
          title: doc.title,
          fileName: doc.fileName,
          pptSlides: JSON.parse(raw) as SlideItem[],
        });
      }
    } catch {
      showToast('Dữ liệu tài liệu bị lỗi.');
    }
  };

  const openCloudDoc = async (doc: CloudDocumentRecord) => {
    if (!requireLicense(doc.title)) return;
    const app = docTypeToAppKind(doc.type);
    const content = extractCloudDraftContent(doc);
    const ext = app === 'word' ? '.docx' : app === 'excel' ? '.xlsx' : '.pptx';
    const fileName = doc.content?.fileName || `${doc.title}${ext}`;
    const existingRecents = await PlatformBridge.files.getRecentDocs();
    const existingLocal = existingRecents.find((d) => d.cloudDocId === doc.id);
    const localId = existingLocal?.id || `cloud_${doc.id}`;
    await PlatformBridge.files.saveJsonDoc(localId, content);
    const updated = await PlatformBridge.files.addRecentDoc({
      id: localId,
      title: doc.title,
      app,
      fileName,
      cloudDocId: doc.id,
      sizeLabel: `${Math.max(1, Math.round(content.length / 1024))} KB`,
    });
    setRecentDocs(updated);
    if (app === 'word') {
      setActiveEditor({ app: 'word', docId: localId, title: doc.title, fileName, wordHtml: content });
    } else if (app === 'excel') {
      setActiveEditor({
        app: 'excel',
        docId: localId,
        title: doc.title,
        fileName,
        excelSheets: JSON.parse(content) as ExcelSheetData[],
      });
    } else {
      setActiveEditor({
        app: 'powerpoint',
        docId: localId,
        title: doc.title,
        fileName,
        pptSlides: JSON.parse(content) as SlideItem[],
      });
    }
  };

  const saveDraft = async (app: AppKind, title: string, content: string, fileName: string, docId?: string) => {
    const id = docId || `doc_${Date.now()}`;
    await PlatformBridge.files.saveJsonDoc(id, content);
    const updated = await PlatformBridge.files.addRecentDoc({
      id,
      title: title || 'Tài liệu',
      app,
      fileName,
      sizeLabel: `${Math.max(1, Math.round(content.length / 1024))} KB`,
    });
    setRecentDocs(updated);
  };

  const openArrayBufferFile = async (name: string, buffer: ArrayBuffer) => {
    if (!requireLicense(name)) return;
    const lower = name.toLowerCase();
    const id = `imp_${Date.now()}`;
    if (lower.endsWith('.docx')) {
      const html = await importDocxToHtml(buffer);
      await saveDraft('word', name.replace(/\.docx$/i, ''), html, name, id);
      setActiveEditor({ app: 'word', docId: id, title: name.replace(/\.docx$/i, ''), fileName: name, wordHtml: html });
    } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
      const text = new TextDecoder().decode(buffer);
      const html = text
        .split(/\r?\n/)
        .map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('');
      await saveDraft('word', name, html, name, id);
      setActiveEditor({ app: 'word', docId: id, title: name, fileName: name, wordHtml: html });
    } else if (lower.endsWith('.xlsx')) {
      const sheets = await importXlsxToSheets(buffer);
      await saveDraft('excel', name.replace(/\.xlsx$/i, ''), JSON.stringify(sheets), name, id);
      setActiveEditor({ app: 'excel', docId: id, title: name.replace(/\.xlsx$/i, ''), fileName: name, excelSheets: sheets });
    } else if (lower.endsWith('.csv')) {
      const csv = new TextDecoder().decode(buffer);
      const sheets = importCsvToSheets(csv, name);
      await saveDraft('excel', name.replace(/\.csv$/i, ''), JSON.stringify(sheets), name, id);
      setActiveEditor({ app: 'excel', docId: id, title: name.replace(/\.csv$/i, ''), fileName: name, excelSheets: sheets });
    } else if (lower.endsWith('.pptx')) {
      const slides = await importPptxToSlides(buffer);
      await saveDraft('powerpoint', name.replace(/\.pptx$/i, ''), JSON.stringify(slides), name, id);
      setActiveEditor({ app: 'powerpoint', docId: id, title: name.replace(/\.pptx$/i, ''), fileName: name, pptSlides: slides });
    } else {
      showToast('Hỗ trợ mở trực tiếp .docx, .xlsx, .csv, .pptx, .txt, .md');
    }
  };
  openFileRef.current = openArrayBufferFile;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      await openArrayBufferFile(file.name, buf);
    } catch (err: any) {
      showToast(`Lỗi đọc tệp: ${err?.message || err}`);
    }
  };

  const openAiAssistant = (appId: 'word' | 'excel' | 'powerpoint' | 'ai', ctx = '') => {
    if (!requireLicense('Talos AI')) return;
    setAiAppId(appId);
    setAiContext(ctx);
    setAiOpen(true);
  };

  const handleCheckUpdate = async () => {
    try {
      const info = await PlatformBridge.shell.checkVersion();
      setVersionInfo(info);
      if (isNewerVersion(info.version, APP_VERSION)) {
        setUpdateModalOpen(true);
      } else {
        showToast(`Bạn đang dùng bản mới nhất (v${APP_VERSION}).`);
      }
    } catch {
      showToast('Không thể kiểm tra cập nhật lúc này.');
    }
  };

  const handleDownloadUpdate = async () => {
    if (!versionInfo?.downloadUrl) {
      showToast('Chưa có đường dẫn tải bản cập nhật.');
      return;
    }
    try {
      if (Capacitor.isNativePlatform()) {
        await Browser.open({ url: versionInfo.downloadUrl });
      } else {
        window.open(versionInfo.downloadUrl, '_blank', 'noopener,noreferrer');
      }
      setUpdateModalOpen(false);
    } catch {
      showToast('Không thể mở trình duyệt để tải APK.');
    }
  };

  const handleRefreshLicense = async () => {
    try {
      const status = await PlatformBridge.license.getStatus();
      setLicenseStatus(status);
      setIsOfflineLicense(false);
      setApiOnline(true);
      showToast(`Đã cập nhật trạng thái: ${status.timeRemaining.formatted}`);
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        await PlatformBridge.clearTokens();
        setLicenseStatus(null);
        setIsOfflineLicense(false);
        showToast('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
      } else {
        showToast('Chưa đăng nhập hoặc mất kết nối server.');
      }
    }
  };

  const handleCloudSync = async () => {
    if (!licenseStatus?.isLoggedIn) {
      setAuthReason('Vui lòng đăng nhập để đồng bộ tài liệu lên Cloud.');
      setAuthModalOpen(true);
      return;
    }
    if (!licenseStatus.canAccessApps) {
      setAuthReason('Tài khoản cần bản quyền hoạt động để đồng bộ Cloud.');
      setAuthModalOpen(true);
      return;
    }

    setCloudSyncing(true);
    setCloudStatus('Đang đồng bộ với server...');
    let uploaded = 0;
    let downloaded = 0;

    try {
      // 1. Fetch remote documents FIRST so stale local drafts never overwrite newer Cloud edits
      const initialRemoteDocs = await PlatformBridge.cloud.listDocuments();
      const remoteById = new Map<string, CloudDocumentRecord>();
      initialRemoteDocs.forEach((rd) => remoteById.set(rd.id, rd));

      // 2. Upload local drafts to Cloud (POST new / PATCH existing when not older than remote)
      const currentRecents = await PlatformBridge.files.getRecentDocs();
      const updatedRecents = [...currentRecents];
      const failedPatchIds = new Set<string>();
      const justUploadedIds = new Set<string>();
      const patchErrors: string[] = [];

      for (let i = 0; i < updatedRecents.length; i++) {
        const doc = updatedRecents[i];
        const raw = await PlatformBridge.files.loadJsonDoc(doc.id);
        if (!raw) continue;

        let payloadContent: Record<string, any>;
        try {
          if (doc.app === 'word') {
            payloadContent = { format: 'talos_mobile_v1', fileName: doc.fileName, html: raw };
          } else if (doc.app === 'excel') {
            payloadContent = { format: 'talos_mobile_v1', fileName: doc.fileName, sheets: JSON.parse(raw) };
          } else {
            payloadContent = { format: 'talos_mobile_v1', fileName: doc.fileName, slides: JSON.parse(raw) };
          }
        } catch {
          continue;
        }

        if (doc.cloudDocId) {
          const remoteMatch = remoteById.get(doc.cloudDocId);
          const remoteTime = remoteMatch?.updatedAt ? new Date(remoteMatch.updatedAt).getTime() : 0;
          const localSyncBaseline = doc.cloudUpdatedAt ?? doc.updatedAt;
          if (remoteTime && remoteTime > localSyncBaseline) {
            // Remote copy is newer; skip uploading stale local draft so step 3 pulls it down
            continue;
          }

          try {
            const patched = await PlatformBridge.cloud.updateDocument(doc.cloudDocId, {
              title: doc.title,
              content: payloadContent,
            });
            const serverTs = patched?.updatedAt ? new Date(patched.updatedAt).getTime() : Date.now();
            const syncedAt = Number.isFinite(serverTs) && serverTs > 0 ? serverTs : Date.now();
            updatedRecents[i] = { ...doc, cloudUpdatedAt: syncedAt };
            await PlatformBridge.files.updateRecentDocMeta(doc.id, { cloudUpdatedAt: syncedAt });
            justUploadedIds.add(doc.cloudDocId);
            uploaded += 1;
          } catch (err: any) {
            if (err?.status === 404) {
              const created = await PlatformBridge.cloud.createDocument({
                title: doc.title,
                type: appKindToDocType(doc.app),
                content: payloadContent,
              });
              const serverTs = created?.updatedAt ? new Date(created.updatedAt).getTime() : Date.now();
              const syncedAt = Number.isFinite(serverTs) && serverTs > 0 ? serverTs : Date.now();
              updatedRecents[i] = { ...doc, cloudDocId: created.id, cloudUpdatedAt: syncedAt };
              await PlatformBridge.files.updateRecentDocMeta(doc.id, { cloudDocId: created.id, cloudUpdatedAt: syncedAt });
              justUploadedIds.add(created.id);
              uploaded += 1;
            } else {
              failedPatchIds.add(doc.cloudDocId);
              patchErrors.push(err?.message || `HTTP ${err?.status || 'error'}`);
            }
          }
        } else {
          const created = await PlatformBridge.cloud.createDocument({
            title: doc.title,
            type: appKindToDocType(doc.app),
            content: payloadContent,
          });
          const serverTs = created?.updatedAt ? new Date(created.updatedAt).getTime() : Date.now();
          const syncedAt = Number.isFinite(serverTs) && serverTs > 0 ? serverTs : Date.now();
          updatedRecents[i] = { ...doc, cloudDocId: created.id, cloudUpdatedAt: syncedAt };
          await PlatformBridge.files.updateRecentDocMeta(doc.id, { cloudDocId: created.id, cloudUpdatedAt: syncedAt });
          justUploadedIds.add(created.id);
          uploaded += 1;
        }
      }

      // 3. Pull newer Cloud docs down (skip docs whose PATCH failed or that were just uploaded)
      const localByCloudId = new Map<string, RecentDocument>();
      updatedRecents.forEach((d) => {
        if (d.cloudDocId) localByCloudId.set(d.cloudDocId, d);
      });

      for (const rDoc of initialRemoteDocs) {
        if (failedPatchIds.has(rDoc.id) || justUploadedIds.has(rDoc.id)) {
          continue;
        }
        const existingLocal = localByCloudId.get(rDoc.id);
        const remoteTime = rDoc.updatedAt ? new Date(rDoc.updatedAt).getTime() : 0;
        const baseline = existingLocal ? (existingLocal.cloudUpdatedAt ?? existingLocal.updatedAt) : 0;
        if (!existingLocal || (remoteTime && remoteTime > baseline)) {
          const content = extractCloudDraftContent(rDoc);
          const app = docTypeToAppKind(rDoc.type);
          const ext = app === 'word' ? '.docx' : app === 'excel' ? '.xlsx' : '.pptx';
          const fileName = rDoc.content?.fileName || `${rDoc.title}${ext}`;
          const localId = existingLocal?.id || `cloud_${rDoc.id}`;
          await PlatformBridge.files.saveJsonDoc(localId, content);
          await PlatformBridge.files.addRecentDoc({
            id: localId,
            title: rDoc.title,
            app,
            fileName,
            cloudDocId: rDoc.id,
            cloudUpdatedAt: remoteTime || Date.now(),
            sizeLabel: `${Math.max(1, Math.round(content.length / 1024))} KB`,
          });
          downloaded += 1;
        }
      }

      let finalRemoteDocs = initialRemoteDocs;
      if (uploaded > 0) {
        try {
          finalRemoteDocs = await PlatformBridge.cloud.listDocuments();
        } catch {
          // keep initial list
        }
      }
      setCloudDocs(finalRemoteDocs);
      setRecentDocs(await PlatformBridge.files.getRecentDocs());
      setApiOnline(true);
      const summary =
        patchErrors.length > 0
          ? `Đồng bộ xong: tải lên ${uploaded}, tải xuống ${downloaded}. Lỗi cập nhật ${patchErrors.length} tệp (${patchErrors[0]}).`
          : `Đồng bộ xong: tải lên ${uploaded}, tải xuống ${downloaded} tài liệu.`;
      setCloudStatus(summary);
      showToast(summary);
    } catch (err: any) {
      const msg =
        err?.status === 401 || err?.status === 403
          ? 'Không có quyền Cloud (kiểm tra đăng nhập / bản quyền).'
          : `Lỗi đồng bộ Cloud: ${err?.message || 'Mất kết nối server'}`;
      setCloudStatus(msg);
      showToast(msg);
    } finally {
      setCloudSyncing(false);
    }
  };

  const hasNewUpdate = Boolean(versionInfo && isNewerVersion(versionInfo.version, APP_VERSION));

  // Active editor screen
  if (activeEditor) {
    return (
      <div className="h-full w-full relative">
        <Suspense
          fallback={
            <div className="h-full flex items-center justify-center bg-[#090d16] text-slate-300 text-sm">
              Đang mở trình soạn thảo...
            </div>
          }
        >
          {activeEditor.app === 'word' && (
            <WordEditorMobile
              key={activeEditor.docId || activeEditor.fileName}
              title={activeEditor.title}
              fileName={activeEditor.fileName}
              initialHtml={activeEditor.wordHtml || '<p></p>'}
              autoSaveEnabled={settings.autoSave}
              autoSaveIntervalSec={settings.autoSaveIntervalSec}
              onBack={() => setActiveEditor(null)}
              onRegisterBackHandler={(fn) => {
                editorBackHandlerRef.current = fn;
              }}
              onSaveDraft={(t, html) => saveDraft('word', t, html, activeEditor.fileName, activeEditor.docId)}
              onOpenAi={(ctx) => openAiAssistant('word', ctx)}
              onToast={showToast}
            />
          )}
          {activeEditor.app === 'excel' && (
            <ExcelEditorMobile
              key={activeEditor.docId || activeEditor.fileName}
              title={activeEditor.title}
              fileName={activeEditor.fileName}
              initialSheets={activeEditor.excelSheets || buildExcelTemplateSheets('e_blank')}
              autoSaveEnabled={settings.autoSave}
              autoSaveIntervalSec={settings.autoSaveIntervalSec}
              onBack={() => setActiveEditor(null)}
              onRegisterBackHandler={(fn) => {
                editorBackHandlerRef.current = fn;
              }}
              onSaveDraft={(t, sheets) =>
                saveDraft('excel', t, JSON.stringify(sheets), activeEditor.fileName, activeEditor.docId)
              }
              onOpenAi={(ctx) => openAiAssistant('excel', ctx)}
              onToast={showToast}
            />
          )}
          {activeEditor.app === 'powerpoint' && (
            <PowerPointEditorMobile
              key={activeEditor.docId || activeEditor.fileName}
              title={activeEditor.title}
              fileName={activeEditor.fileName}
              initialSlides={activeEditor.pptSlides || buildPptTemplateSlides('p_blank')}
              autoSaveEnabled={settings.autoSave}
              autoSaveIntervalSec={settings.autoSaveIntervalSec}
              onBack={() => setActiveEditor(null)}
              onRegisterBackHandler={(fn) => {
                editorBackHandlerRef.current = fn;
              }}
              onSaveDraft={(t, slides) =>
                saveDraft('powerpoint', t, JSON.stringify(slides), activeEditor.fileName, activeEditor.docId)
              }
              onOpenAi={(ctx) => openAiAssistant('powerpoint', ctx)}
              onToast={showToast}
            />
          )}
        </Suspense>

        <AiBottomSheet
          open={aiOpen}
          appId={aiAppId}
          contextText={aiContext}
          onClose={() => setAiOpen(false)}
          onRequireLicense={() => {
            setAuthReason('Cần bản quyền hoạt động để sử dụng Talos AI.');
            setAuthModalOpen(true);
          }}
        />
        <AuthLicenseModal
          open={authModalOpen}
          reasonMessage={authReason}
          licenseStatus={licenseStatus}
          onClose={() => setAuthModalOpen(false)}
          onAuthChange={(st) => {
            setLicenseStatus(st);
            setIsOfflineLicense(false);
          }}
          onToast={showToast}
        />
        {toast && <Toast msg={toast} />}
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col bg-[#090d16] text-slate-100">
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,.xlsx,.csv,.pptx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/csv,text/plain"
        className="hidden"
        onChange={handleFilePick}
      />

      {/* Top App Bar */}
      <header className="safe-top bg-[#111827]/95 backdrop-blur border-b border-slate-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="./icons/suite.png" alt="Talos Office" className="w-8 h-8 rounded-xl shadow" />
          <div>
            <div className="text-sm font-extrabold tracking-tight text-white flex items-center gap-1.5">
              <span>Talos Office</span>
              {isOfflineLicense && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 text-[9px] font-bold text-amber-300">
                  Offline
                </span>
              )}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center gap-1">
              {apiOnline === null ? (
                <span>Đang kết nối...</span>
              ) : apiOnline ? (
                <>
                  <Wifi className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-400">HTTPS sẵn sàng</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3 h-3 text-amber-400" />
                  <span className="text-amber-400">Chế độ offline</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          onClick={() => {
            setAuthReason(undefined);
            setAuthModalOpen(true);
          }}
          className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 border ${
            licenseStatus?.canAccessApps
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-blue-600/20 border-blue-500/30 text-blue-300'
          }`}
        >
          {licenseStatus?.isLoggedIn ? (
            <>
              <Crown className="w-3.5 h-3.5" />
              {licenseStatus.canAccessApps ? 'VIP' : 'Mua gói'}
            </>
          ) : (
            'Đăng nhập'
          )}
        </button>
      </header>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto">
        {tab === 'home' && (
          <div className="p-4 space-y-5 pb-24">
            <div className="space-y-1">
              <h1 className="text-xl font-extrabold text-white">
                Xin chào{licenseStatus?.user?.fullName ? `, ${licenseStatus.user.fullName.split(' ').pop()}` : ''}!
              </h1>
              <p className="text-xs text-slate-400">
                Bộ văn phòng di động Word, Excel, PowerPoint, 36 mẫu Việt hóa & Talos AI.
              </p>
            </div>

            {hasNewUpdate && versionInfo && (
              <button
                onClick={() => setUpdateModalOpen(true)}
                className="w-full rounded-2xl p-3 bg-blue-600/15 border border-blue-500/40 flex items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Download className="w-4 h-4 text-blue-400 shrink-0" />
                  <div className="text-xs">
                    <div className="font-bold text-blue-200">Có bản cập nhật mới v{versionInfo.version}</div>
                    <div className="text-[11px] text-slate-300">Chạm để xem ghi chú & tải APK</div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold shrink-0">
                  Cập nhật
                </span>
              </button>
            )}

            {licenseStatus?.requiresPurchase && (
              <button
                onClick={() => {
                  setAuthReason('Tài khoản Google/Email chưa có bản quyền hoạt động. Vui lòng chọn gói để mở khóa.');
                  setAuthModalOpen(true);
                }}
                className="w-full text-left rounded-2xl p-4 bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-blue-500/20 border border-amber-500/40 flex items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-bold text-amber-200">Chưa có bản quyền</div>
                    <div className="text-xs text-amber-100/80">
                      Bấm để xem bảng giá (từ 99k) & quét QR VietQR VPBank.
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-xs font-extrabold shrink-0">
                  Mở khóa
                </span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-3">
              <QuickCard
                title="Talos Word"
                desc="Soạn thảo .DOCX"
                icon="./icons/word.png"
                accent="from-blue-600/25 to-blue-900/10 border-blue-500/30"
                onClick={() => openBlankApp('word')}
              />
              <QuickCard
                title="Talos Excel"
                desc="Bảng tính .XLSX"
                icon="./icons/excel.png"
                accent="from-emerald-600/25 to-emerald-900/10 border-emerald-500/30"
                onClick={() => openBlankApp('excel')}
              />
              <QuickCard
                title="Talos PPT"
                desc="Slide .PPTX"
                icon="./icons/powerpoint.png"
                accent="from-orange-600/25 to-orange-900/10 border-orange-500/30"
                onClick={() => openBlankApp('powerpoint')}
              />
              <QuickCard
                title="Talos AI"
                desc="Trợ lý thông minh"
                icon="./icons/ai.png"
                accent="from-purple-600/25 to-purple-900/10 border-purple-500/30"
                onClick={() => openAiAssistant('ai')}
              />
            </div>

            <button
              onClick={() => setTab('templates')}
              className="w-full rounded-2xl bg-[#111827] border border-slate-800 p-3.5 flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <LayoutGrid className="w-5 h-5" />
                </div>
                <div className="text-left">
                  <div className="text-sm font-bold text-white">Khám phá 36 mẫu Việt hóa</div>
                  <div className="text-xs text-slate-400">12 Word • 12 Excel • 12 PowerPoint</div>
                </div>
              </div>
              <span className="text-xs text-blue-400 font-bold">Xem →</span>
            </button>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Tài liệu gần đây</h2>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs text-blue-400 font-semibold flex items-center gap-1"
                >
                  <FilePlus2 className="w-3.5 h-3.5" /> Mở tệp
                </button>
              </div>
              {recentDocs.length === 0 ? (
                <div className="rounded-2xl bg-[#111827]/70 border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
                  Chưa có tài liệu nào. Tạo mới hoặc mở từ tab 36 mẫu.
                </div>
              ) : (
                <div className="space-y-2">
                  {recentDocs.map((doc) => (
                    <div
                      key={doc.id}
                      onClick={() => openRecent(doc)}
                      className="rounded-2xl bg-[#111827] border border-slate-800 p-3 flex items-center gap-3 cursor-pointer"
                    >
                      <img
                        src={
                          doc.app === 'word'
                            ? './icons/word.png'
                            : doc.app === 'excel'
                              ? './icons/excel.png'
                              : './icons/powerpoint.png'
                        }
                        alt=""
                        className="w-9 h-9 rounded-xl shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{doc.title}</span>
                          {doc.cloudDocId && <Cloud className="w-3 h-3 text-blue-400 shrink-0" />}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {doc.fileName} • {doc.sizeLabel} • {new Date(doc.updatedAt).toLocaleDateString('vi-VN')}
                        </div>
                      </div>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          const next = await PlatformBridge.files.removeRecentDoc(doc.id);
                          setRecentDocs(next);
                        }}
                        className="p-2 text-slate-500 hover:text-red-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'templates' && (
          <TemplatesTab
            onUseTemplate={openTemplate}
            onRegisterBackHandler={(fn) => {
              overlayBackHandlerRef.current = fn;
            }}
          />
        )}

        {tab === 'open' && (
          <div className="p-5 pb-24 space-y-5">
            <div className="space-y-2">
              <h2 className="text-lg font-extrabold text-white">Mở tệp từ thiết bị</h2>
              <p className="text-xs text-slate-400">
                Chọn tệp từ bộ nhớ máy Android, Google Drive, Zalo hoặc Gmail (hỗ trợ .docx, .xlsx, .csv, .pptx, .txt, .md).
              </p>
            </div>

            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-10 rounded-3xl border-2 border-dashed border-blue-500/40 bg-blue-500/5 flex flex-col items-center gap-3 text-blue-300"
            >
              <FolderOpen className="w-10 h-10" />
              <div className="text-sm font-bold">Chạm để chọn tệp văn phòng</div>
              <div className="text-[11px] text-slate-400">.DOCX • .XLSX • .CSV • .PPTX • .TXT</div>
            </button>

            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-3 space-y-1">
                <FileText className="w-5 h-5 text-blue-400 mx-auto" />
                <div>Word DOCX</div>
              </div>
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-3 space-y-1">
                <FileSpreadsheet className="w-5 h-5 text-emerald-400 mx-auto" />
                <div>Excel XLSX</div>
              </div>
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-3 space-y-1">
                <Presentation className="w-5 h-5 text-orange-400 mx-auto" />
                <div>PPTX Slide</div>
              </div>
            </div>

            {/* Cloud Draft Sync Card */}
            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">Đồng bộ Cloud</div>
                    <div className="text-[11px] text-slate-400">
                      Tải bản nháp lên & kéo tài liệu từ tài khoản Talos
                    </div>
                  </div>
                </div>
              </div>

              <button
                onClick={handleCloudSync}
                disabled={cloudSyncing}
                className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${cloudSyncing ? 'animate-spin' : ''}`} />
                {cloudSyncing ? 'Đang đồng bộ...' : 'Đồng bộ Cloud'}
              </button>

              <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
                <span className="flex items-center gap-1">
                  <CloudUpload className="w-3.5 h-3.5 text-emerald-400" /> {recentDocs.length} bản nháp máy
                </span>
                <span className="flex items-center gap-1">
                  <CloudDownload className="w-3.5 h-3.5 text-blue-400" /> {cloudDocs.length} tệp Cloud
                </span>
              </div>

              {cloudStatus && (
                <div className="text-[11px] text-slate-300 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
                  {cloudStatus}
                </div>
              )}

              {cloudDocs.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Tài liệu trên Cloud</div>
                  {cloudDocs.slice(0, 8).map((doc) => (
                    <button
                      key={doc.id}
                      onClick={() => openCloudDoc(doc)}
                      className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 flex items-center gap-2.5 text-left"
                    >
                      <img
                        src={
                          doc.type === 'WORD'
                            ? './icons/word.png'
                            : doc.type === 'EXCEL'
                              ? './icons/excel.png'
                              : './icons/powerpoint.png'
                        }
                        alt=""
                        className="w-7 h-7 rounded-lg shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">{doc.title}</div>
                        <div className="text-[10px] text-slate-400">
                          {doc.type} • v{doc.version || 1}
                          {doc.updatedAt ? ` • ${new Date(doc.updatedAt).toLocaleDateString('vi-VN')}` : ''}
                        </div>
                      </div>
                      <CloudDownload className="w-4 h-4 text-blue-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'account' && (
          <div className="p-4 pb-24 space-y-4">
            <h2 className="text-lg font-extrabold text-white">Tài khoản & Bản quyền</h2>

            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-3">
              {licenseStatus?.isLoggedIn ? (
                <>
                  <div className="flex items-center gap-3">
                    {licenseStatus.user.avatarUrl ? (
                      <img src={licenseStatus.user.avatarUrl} alt="" className="w-12 h-12 rounded-full" />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center font-bold text-lg text-white">
                        {(licenseStatus.user.fullName || 'U').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{licenseStatus.user.fullName}</span>
                        {isOfflineLicense && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold shrink-0">
                            Offline
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 truncate">{licenseStatus.user.email}</div>
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Gói hiện tại</span>
                      <span className="font-bold text-white">{licenseStatus.user.planName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Trạng thái</span>
                      <span className={`font-bold ${licenseStatus.canAccessApps ? 'text-emerald-400' : 'text-amber-400'}`}>
                        {licenseStatus.timeRemaining.formatted}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Hạn sử dụng</span>
                      <span className="text-slate-200">{licenseStatus.user.expiresAtFormatted}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setAuthReason(undefined);
                        setAuthModalOpen(true);
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Crown className="w-3.5 h-3.5" /> Mua / Gia hạn
                    </button>
                    <button
                      onClick={handleRefreshLicense}
                      className="px-3 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Làm mới
                    </button>
                  </div>
                  <button
                    onClick={async () => {
                      await PlatformBridge.auth.logout();
                      setLicenseStatus(null);
                      setIsOfflineLicense(false);
                      setCloudDocs([]);
                      setCloudStatus(null);
                      showToast('Đã đăng xuất.');
                    }}
                    className="w-full py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Đăng xuất
                  </button>
                </>
              ) : (
                <div className="space-y-3 text-center py-2">
                  <img src="./icons/suite.png" alt="" className="w-14 h-14 rounded-2xl mx-auto" />
                  <div className="text-sm font-bold text-white">Đăng nhập đồng bộ Talos Office</div>
                  <div className="text-xs text-slate-400">
                    Sử dụng chung tài khoản Google & bản quyền với phiên bản PC Windows.
                  </div>
                  <button
                    onClick={() => {
                      setAuthReason(undefined);
                      setAuthModalOpen(true);
                    }}
                    className="w-full py-3 rounded-xl bg-blue-600 text-white font-bold text-sm"
                  >
                    Đăng nhập / Tiếp tục với Google
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#111827] border border-slate-800 p-4 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Phiên bản APK</span>
                <span className="text-white font-semibold">v{APP_VERSION}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">API Endpoint</span>
                <span className="text-emerald-400 font-mono text-[10px]">office-api.downloadtainguyen.com</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Bản mới nhất trên server</span>
                <span className="text-slate-200">{versionInfo ? `v${versionInfo.version}` : '—'}</span>
              </div>
              <button
                onClick={handleCheckUpdate}
                className="w-full py-2.5 rounded-xl bg-slate-800 text-slate-200 font-semibold flex items-center justify-center gap-1.5 mt-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" /> Kiểm tra cập nhật
              </button>
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <SettingsTab
            settings={settings}
            draftCount={recentDocs.length}
            versionInfo={versionInfo}
            onChangeSettings={handleChangeSettings}
            onClearDrafts={handleClearDrafts}
            onCheckUpdate={handleCheckUpdate}
            onToast={showToast}
          />
        )}
      </main>

      {/* Bottom Tab Bar (5 tabs) */}
      <nav className="safe-bottom bg-[#111827]/95 backdrop-blur border-t border-slate-800 grid grid-cols-5 px-1 py-1.5">
        <NavItem icon={<Home className="w-5 h-5" />} label="Trang chủ" active={tab === 'home'} onClick={() => setTab('home')} />
        <NavItem
          icon={<LayoutGrid className="w-5 h-5" />}
          label="36 mẫu"
          active={tab === 'templates'}
          onClick={() => setTab('templates')}
        />
        <NavItem icon={<FolderOpen className="w-5 h-5" />} label="Mở tệp" active={tab === 'open'} onClick={() => setTab('open')} />
        <NavItem icon={<User className="w-5 h-5" />} label="Tài khoản" active={tab === 'account'} onClick={() => setTab('account')} />
        <NavItem icon={<Settings className="w-5 h-5" />} label="Cài đặt" active={tab === 'settings'} onClick={() => setTab('settings')} />
      </nav>

      {/* In-App APK Auto-Update Modal */}
      {updateModalOpen && versionInfo && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#111827] border border-slate-700 rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <Download className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">Đã có bản cập nhật mới!</h3>
                  <div className="text-xs text-slate-400">
                    v{APP_VERSION} → <span className="text-emerald-400 font-bold">v{versionInfo.version}</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setUpdateModalOpen(false)}
                className="p-1.5 rounded-full bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {versionInfo.releasedAt && (
              <div className="text-[11px] text-slate-400">
                Ngày phát hành: <span className="text-slate-200 font-semibold">{versionInfo.releasedAt}</span>
              </div>
            )}

            <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-1">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Có gì mới</div>
              <div className="text-xs text-slate-200 whitespace-pre-line leading-relaxed max-h-40 overflow-y-auto">
                {versionInfo.notes || 'Cải thiện hiệu năng, bảo mật và sửa lỗi.'}
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setUpdateModalOpen(false)}
                className="px-4 py-3 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold"
              >
                Để sau
              </button>
              <button
                onClick={handleDownloadUpdate}
                className="flex-1 py-3 rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Tải bản cập nhật
              </button>
            </div>
          </div>
        </div>
      )}

      <AiBottomSheet
        open={aiOpen}
        appId={aiAppId}
        contextText={aiContext}
        onClose={() => setAiOpen(false)}
        onRequireLicense={() => {
          setAuthReason('Cần bản quyền hoạt động để sử dụng Talos AI.');
          setAuthModalOpen(true);
        }}
      />
      <AuthLicenseModal
        open={authModalOpen}
        reasonMessage={authReason}
        licenseStatus={licenseStatus}
        onClose={() => setAuthModalOpen(false)}
        onAuthChange={(st) => {
          setLicenseStatus(st);
          setIsOfflineLicense(false);
        }}
        onToast={showToast}
      />
      {toast && <Toast msg={toast} />}
    </div>
  );
}

function QuickCard({
  title,
  desc,
  icon,
  accent,
  onClick,
}: {
  title: string;
  desc: string;
  icon: string;
  accent: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-2xl p-3.5 border bg-gradient-to-br ${accent} text-left flex flex-col gap-2.5 active:scale-[0.98] transition`}
    >
      <img src={icon} alt={title} className="w-10 h-10 rounded-xl shadow" />
      <div>
        <div className="text-sm font-extrabold text-white">{title}</div>
        <div className="text-[11px] text-slate-300/80">{desc}</div>
      </div>
    </button>
  );
}

function NavItem({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition ${
        active ? 'text-blue-400' : 'text-slate-400'
      }`}
    >
      {icon}
      <span className="text-[10px] font-semibold truncate max-w-full">{label}</span>
    </button>
  );
}

function Toast({ msg }: { msg: string }) {
  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[60] max-w-[90vw] px-4 py-2.5 rounded-2xl bg-slate-900/95 border border-slate-700 text-xs font-semibold text-white shadow-2xl">
      {msg}
    </div>
  );
}
