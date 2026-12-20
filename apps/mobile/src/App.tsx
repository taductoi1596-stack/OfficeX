import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Home,
  LayoutGrid,
  LogOut,
  Presentation,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Capacitor } from '@capacitor/core';
import { APP_VERSION, PlatformBridge } from './bridge/PlatformBridge';
import AiBottomSheet from './components/AiBottomSheet';
import AuthLicenseModal from './components/AuthLicenseModal';
import TemplatesTab from './components/TemplatesTab';
import {
  buildExcelTemplateSheets,
  buildPptTemplateSlides,
  buildWordTemplateHtml,
} from './data/templatesCatalog';
import type {
  ActiveEditorState,
  AppKind,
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

type TabId = 'home' | 'templates' | 'open' | 'account';

export default function App() {
  const [tab, setTab] = useState<TabId>('home');
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [recentDocs, setRecentDocs] = useState<RecentDocument[]>([]);
  const [activeEditor, setActiveEditor] = useState<ActiveEditorState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiContext, setAiContext] = useState('');
  const [aiAppId, setAiAppId] = useState<'word' | 'excel' | 'powerpoint' | 'ai'>('ai');
  const [versionInfo, setVersionInfo] = useState<MobileVersionInfo | null>(null);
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
  const uiStateRef = useRef({ authModalOpen: false, aiOpen: false, hasEditor: false, tab: 'home' as TabId });
  uiStateRef.current = { authModalOpen, aiOpen, hasEditor: Boolean(activeEditor), tab };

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
      StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      StatusBar.setBackgroundColor({ color: '#090d16' }).catch(() => {});
      SplashScreen.hide().catch(() => {});
    }

    // Android hardware/gesture back button handling
    let backSub: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      CapApp.addListener('backButton', () => {
        const st = uiStateRef.current;
        if (st.authModalOpen) {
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
      }).then((sub) => {
        backSub = sub;
      }).catch(() => {});
    }

    (async () => {
      const [online, recents] = await Promise.all([
        PlatformBridge.shell.checkHealth(),
        PlatformBridge.files.getRecentDocs(),
      ]);
      setApiOnline(online);
      setRecentDocs(recents);

      const { accessToken } = await PlatformBridge.getTokens();
      if (accessToken) {
        try {
          const status = await PlatformBridge.license.getStatus();
          setLicenseStatus(status);
        } catch (err: any) {
          // Only clear tokens on explicit 401/403; keep session when offline or server restarts
          if (err?.status === 401 || err?.status === 403) {
            await PlatformBridge.clearTokens();
          }
        }
      }

      PlatformBridge.shell.checkVersion().then(setVersionInfo).catch(() => {});
      authReadyRef.current = true;
      // Drain buffered cold-start intent file only if license allows opening; otherwise keep buffered until login/purchase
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

    // Listen for Android file open intents using fresh ref + buffer before auth check resolves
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
      if (info.version !== APP_VERSION) {
        showToast(`Đã có bản mới v${info.version}!`);
      } else {
        showToast(`Bạn đang dùng bản mới nhất (v${APP_VERSION}).`);
      }
    } catch {
      showToast('Không thể kiểm tra cập nhật lúc này.');
    }
  };

  const handleRefreshLicense = async () => {
    try {
      const status = await PlatformBridge.license.getStatus();
      setLicenseStatus(status);
      showToast(`Đã cập nhật trạng thái: ${status.timeRemaining.formatted}`);
    } catch {
      showToast('Chưa đăng nhập hoặc mất kết nối server.');
    }
  };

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
              onBack={() => setActiveEditor(null)}
              onRegisterBackHandler={(fn) => { editorBackHandlerRef.current = fn; }}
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
              onBack={() => setActiveEditor(null)}
              onRegisterBackHandler={(fn) => { editorBackHandlerRef.current = fn; }}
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
              onBack={() => setActiveEditor(null)}
              onRegisterBackHandler={(fn) => { editorBackHandlerRef.current = fn; }}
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
          onAuthChange={setLicenseStatus}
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
            <div className="text-sm font-extrabold tracking-tight text-white">Talos Office</div>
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
            {/* Greeting */}
            <div className="space-y-1">
              <h1 className="text-xl font-extrabold text-white">
                Xin chào{licenseStatus?.user?.fullName ? `, ${licenseStatus.user.fullName.split(' ').pop()}` : ''}!
              </h1>
              <p className="text-xs text-slate-400">
                Bộ văn phòng di động Word, Excel, PowerPoint, 36 mẫu Việt hóa & Talos AI.
              </p>
            </div>

            {/* Purchase banner if unlicensed */}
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

            {/* 4 Quick Apps */}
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

            {/* Templates shortcut */}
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

            {/* Recent documents */}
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
                        <div className="text-sm font-semibold text-white truncate">{doc.title}</div>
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
            onRegisterBackHandler={(fn) => { overlayBackHandlerRef.current = fn; }}
          />
        )}

        {tab === 'open' && (
          <div className="p-5 pb-24 space-y-4">
            <h2 className="text-lg font-extrabold text-white">Mở tệp từ thiết bị</h2>
            <p className="text-xs text-slate-400">
              Chọn tệp từ bộ nhớ máy Android, Google Drive, Zalo hoặc Gmail (hỗ trợ .docx, .xlsx, .csv, .pptx, .txt, .md).
            </p>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-12 rounded-3xl border-2 border-dashed border-blue-500/40 bg-blue-500/5 flex flex-col items-center gap-3 text-blue-300"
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
                      <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center font-bold text-lg">
                        {(licenseStatus.user.fullName || 'U').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-white truncate">{licenseStatus.user.fullName}</div>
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
                      showToast('Đã đăng xuất.');
                    }}
                    className="w-full py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs font-semibold flex items-center justify-center gap-1.5"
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
      </main>

      {/* Bottom Tab Bar */}
      <nav className="safe-bottom bg-[#111827]/95 backdrop-blur border-t border-slate-800 grid grid-cols-4 px-2 py-1.5">
        <NavItem icon={<Home className="w-5 h-5" />} label="Trang chủ" active={tab === 'home'} onClick={() => setTab('home')} />
        <NavItem
          icon={<LayoutGrid className="w-5 h-5" />}
          label="36 mẫu"
          active={tab === 'templates'}
          onClick={() => setTab('templates')}
        />
        <NavItem icon={<FolderOpen className="w-5 h-5" />} label="Mở tệp" active={tab === 'open'} onClick={() => setTab('open')} />
        <NavItem icon={<User className="w-5 h-5" />} label="Tài khoản" active={tab === 'account'} onClick={() => setTab('account')} />
      </nav>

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
        onAuthChange={setLicenseStatus}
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
      <span className="text-[10px] font-semibold">{label}</span>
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
