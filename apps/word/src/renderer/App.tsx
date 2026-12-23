import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Ribbon } from '@officex/ui';
import {
  IconWord, IconSave, IconUndo, IconRedo,
} from '@officex/icons';
import { EngineProvider, useEngines } from './EngineContext';
import { TranslationMemoryEngine } from './ai/workflow/TranslationMemoryEngine';
import { AIProviderManager } from './ai/AIProviderManager';
import { ParagraphNode, RunNode } from '@officex/object-model-engine';
import { CanvasEditor } from './CanvasEditor';
import { useRibbonState, RibbonController } from './RibbonController';
import { CommandDispatcher } from './CommandDispatcher';
import { EditorAPI } from './editorApi';
import { ShortcutManager } from './ShortcutManager';
import { ClipboardEngine, ClipboardHistoryItem } from './ClipboardEngine';
import { FontGroup } from './FontGroup';
import { ParagraphGroup } from './ParagraphGroup';
import { ParagraphDialog } from './ParagraphDialog';
import { StylesGroup } from './StylesGroup';
import { StylePane } from './StylePane';
import { StyleInspector } from './StyleInspector';
import { StyleManagerDialog } from './StyleManagerDialog';
import { FindPane } from './FindPane';
import { GoToDialog } from './GoToDialog';
import { AIPanelHost } from './AIPanelHost';
import { AIPanelManager } from './AIPanelManager';
import { AIRibbonGroup } from './AIRibbonGroup';
import { RBtn, RGroup } from './SharedComponents';
import { HomeRibbon } from './HomeRibbon';
import { FileMenu } from './file/FileMenu';
import { FileEngine } from './file/FileEngine';
import { FileCommandRegistry } from './file/fileCommands';
import { FileRibbon } from './file/FileRibbon';
import { FileStorageEngine } from './file/FileStorageEngine';
import { FolderSaveDialog } from './file/FolderSaveDialog';
import { buildWordTemplateDocJson } from './templates';
import { SmartArtDesignRibbon } from './ribbons/SmartArtDesignRibbon';
import { SmartArtFormatRibbon } from './ribbons/SmartArtFormatRibbon';
import { InsertPageCommandRegistry } from './insert/insertPageCommands';
import { InsertPageEngine } from './insert/InsertPageEngine';
import { InsertTableCommandRegistry } from './insert/insertTableCommands';
import { InsertTableEngine } from './insert/InsertTableEngine';
import { TableDesignRibbon } from './table/TableDesignRibbon';
import { InsertShapeCommandRegistry } from './insert/insertShapeCommands';
import { InsertShapeEngine } from './insert/InsertShapeEngine';
import { InsertChartCommandRegistry } from './insert/insertChartCommands';
import { InsertChartEngine } from './insert/InsertChartEngine';
import { InsertSmartArtCommandRegistry } from './insert/insertSmartArtCommands';
import { InsertSmartArtEngine } from './insert/InsertSmartArtEngine';
import { InsertTextCommandRegistry } from './insert/insertTextCommands';
import { InsertTextEngine } from './insert/InsertTextEngine';
import { InsertHeaderFooterCommandRegistry } from './insert/insertHeaderFooterCommands';
import { InsertHeaderFooterEngine } from './insert/InsertHeaderFooterEngine';
import { InsertReferenceCommandRegistry } from './insert/insertReferenceCommands';
import { InsertReferenceEngine } from './insert/InsertReferenceEngine';
import { InsertEquationCommandRegistry } from './insert/insertEquationCommands';
import { InsertEquationEngine } from './insert/InsertEquationEngine';
import { InsertSymbolCommandRegistry } from './insert/insertSymbolCommands';
import { InsertSymbolEngine } from './insert/InsertSymbolEngine';
import { InsertMediaCommandRegistry } from './insert/insertMediaCommands';
import { InsertMediaEngine } from './insert/InsertMediaEngine';
import { InsertObjectCommandRegistry } from './insert/insertObjectCommands';
import { InsertObjectEngine } from './insert/InsertObjectEngine';
import { InsertFormCommandRegistry } from './insert/insertFormCommands';
import { InsertFormEngine } from './insert/InsertFormEngine';
import { SmartArtGalleryModal } from './insert/SmartArtGalleryModal';
import { InsertAICommandRegistry } from './insert/insertAICommands';
import { InsertAIEngine } from './insert/InsertAIEngine';
import { InsertPluginCommandRegistry } from './insert/insertPluginCommands';
import { InsertPluginEngine } from './insert/InsertPluginEngine';
import { InsertIconCommandRegistry } from './insert/insertIconCommands';
import { InsertModel3DCommandRegistry } from './insert/insertModel3DCommands';
import { InsertCommentCommandRegistry } from './insert/insertCommentCommands';
import { InsertRibbon } from './insert/InsertRibbon';
import { TableLayoutRibbon } from './table/TableLayoutRibbon';
import { LayoutCommandRegistry } from './layout/layoutCommands';
import { LayoutEngine } from './layout/LayoutEngine';
import { LayoutRibbon } from './layout/LayoutRibbon';
import { ReferenceCommandRegistry } from './references/referenceCommands';
import { ReferenceEngine, type CitationSource } from './references/ReferenceEngine';
import { insertText as insertDocText } from './document/DocumentEngine';
import { sanitizeHexColor } from './utils/sanitize';
import { ReferencesRibbon } from './references/ReferencesRibbon';
import { ReviewCommandRegistry } from './review/reviewCommands';
import { ReviewEngine, ReviewState } from './review/ReviewEngine';
import { ReviewRibbon } from './review/ReviewRibbon';
import { ReviewPanel } from './review/ReviewPanel';
import { CompareDocsModal } from './review/CompareDocsModal';
import { DrawStore } from './draw/DrawStore';
import { ViewCommandRegistry } from './view/viewCommands';
import { ViewEngine, ViewState } from './view/ViewEngine';
import { ViewRibbon } from './view/ViewRibbon';
import { NavigationPane, extractHeadings } from './view/NavigationPane';
import { DesignEngine, DesignState } from './design/DesignEngine';
import { OnlineImageModal } from './insert/OnlineImageModal';
import { InsertPictureEngine } from './insert/InsertPictureEngine';
import { applySharedPreferences, loadAndSubscribePreferences } from './preferences';
import { ContextCommandRegistry } from './context/contextCommands';
import { ContextEngine } from './context/ContextEngine';
import { ContextMenuProvider } from './context/ContextMenuProvider';
import { InternalCommandRegistry } from './internal/internalCommands';
import { InternalEngine } from './internal/InternalEngine';
import { AICommandRegistry } from './ai_commands/aiCommands';
import { AIEngine } from './ai_commands/AIEngine';
import { AIRibbon } from './ai_commands/AIRibbon';
import { InsertPictureCommandRegistry } from './insert/insertPictureCommands';
import { DrawRibbon } from './draw/DrawRibbon';
import { DrawPensCommandRegistry } from './draw/drawPensCommands';
import { DrawHighlighterCommandRegistry } from './draw/drawHighlighterCommands';
import { DrawEraserCommandRegistry } from './draw/drawEraserCommands';
import { DrawLassoCommandRegistry } from './draw/drawLassoCommands';
import { DrawInkToolsCommandRegistry } from './draw/drawInkToolsCommands';
import { DrawInkToShapeCommandRegistry } from './draw/drawInkToShapeCommands';
import { HeaderFooterRibbon } from './headerfooter/HeaderFooterRibbon';
import { DrawInkToTextCommandRegistry } from './draw/drawInkToTextCommands';
import { DrawInkToMathCommandRegistry } from './draw/drawInkToMathCommands';
import { DrawInkReplayCommandRegistry } from './draw/drawInkReplayCommands';
import { DrawRulerCommandRegistry } from './draw/drawRulerCommands';
import { DrawCanvasCommandRegistry } from './draw/drawCanvasCommands';
import { DrawAICommandRegistry } from './draw/drawAICommands';
import { DesignRibbon } from './design/DesignRibbon';
import { DesignThemesCommandRegistry } from './design/designThemesCommands';
import { DesignColorsCommandRegistry } from './design/designColorsCommands';
import { DesignFontsCommandRegistry } from './design/designFontsCommands';
import { DesignSpacingCommandRegistry } from './design/designSpacingCommands';
import { DesignEffectsCommandRegistry } from './design/designEffectsCommands';
import { DesignStyleSetCommandRegistry } from './design/designStyleSetCommands';
import { DesignPageBackgroundCommandRegistry } from './design/designPageBackgroundCommands';
import { DesignWatermarkCommandRegistry } from './design/designWatermarkCommands';
import { DesignPageColorCommandRegistry } from './design/designPageColorCommands';
import { DesignPageBordersCommandRegistry } from './design/designPageBordersCommands';
import { DesignFormatCommandRegistry } from './design/designFormatCommands';
import { DesignAICommandRegistry } from './design/designAICommands';
import { MailingsRibbon } from './mailings/MailingsRibbon';
import { DeveloperRibbon } from './developer/DeveloperRibbon';
import { HelpRibbon } from './help/HelpRibbon';
import { SearchBox } from './components/Ribbon/SearchBox';
import { EquationPanel } from './insert/EquationPanel';
import '@officex/theme/dist/index.css';

// ─── Clipboard History Hook ───────────────────────────────────────────────────
function useClipboardHistory() {
  const [history, setHistory] = useState<ClipboardHistoryItem[]>(() => ClipboardEngine.getHistory());
  useEffect(() => {
    return ClipboardEngine.subscribeHistory(() => {
      setHistory([...ClipboardEngine.getHistory()]);
    });
  }, []);
  return history;
}

const ipc = (window as any).ipc;
const closeWindow = async () => {
  const electronAPI = (window as any).electronAPI;
  try {
    if (electronAPI?.closeWindow) {
      await electronAPI.closeWindow();
      return;
    }
    if (ipc && typeof ipc.invoke === 'function') {
      await ipc.invoke('window-close');
      return;
    }
  } catch {}
  try {
    window.close();
  } catch {}
};
const minimizeWindow = () => (window as any).electronAPI?.minimizeWindow?.() ?? ipc?.invoke('window-minimize');
const maximizeWindow = () => (window as any).electronAPI?.maximizeWindow?.() ?? ipc?.invoke('window-maximize');

const ribbonTabs = [
  { id: 'file', label: 'File' },
  { id: 'home', label: 'Home' },
  { id: 'insert', label: 'Insert' },
  { id: 'draw', label: 'Draw' },
  { id: 'layout', label: 'Layout' },
  { id: 'design', label: 'Design' },
  { id: 'references', label: 'References' },
  { id: 'mailings', label: 'Mailings' },
  { id: 'review', label: 'Review' },
  { id: 'view', label: 'View' },
  { id: 'ai', label: 'AI' },
];

// ─── Format via execCommand (preserves selection) ─────────────────────────────
function fmt(command: string, value?: string) {
  document.execCommand(command, false, value);
}

// ─── Word Editor ──────────────────────────────────────────────────────────────
function WordEditor() {
  const {
    historyManager, documentManager, documentRoot,
    activeDocumentId, cacheManager,
  } = useEngines();

  const [activeTab, setActiveTab] = useState('home');
  const [isDirty, setIsDirty]     = useState(false);
  const [showParaDialog, setShowParaDialog] = useState(false);
  const [showStylePane, setShowStylePane] = useState(false);
  const [showStyleInspector, setShowStyleInspector] = useState(false);
  const [showStyleManager, setShowStyleManager] = useState(false);
  const [showFindPane, setShowFindPane] = useState(false);
  const [showGoToDialog, setShowGoToDialog] = useState(false);
  const [showSmartArtGallery, setShowSmartArtGallery] = useState(false);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [fileMenuSection, setFileMenuSection] = useState<any>('new');
  const [isInHeaderFooter, setIsInHeaderFooter] = useState(false);
  const [showEquationPanel, setShowEquationPanel] = useState(false);
  const [showOnlineImageModal, setShowOnlineImageModal] = useState(false);
  const [showSourcesModal, setShowSourcesModal] = useState(false);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [decryptPrompt, setDecryptPrompt] = useState<{
    fileName: string;
    errorMessage?: string;
    mode?: 'decrypt' | 'encrypt';
    resolve: (pwd: string | null) => void;
  } | null>(null);
  const [decryptInput, setDecryptInput] = useState('');
  const [sourcesList, setSourcesList] = useState<CitationSource[]>(() => ReferenceEngine.getSources());
  const [newSourceDraft, setNewSourceDraft] = useState({ author: '', title: '', year: String(new Date().getFullYear()), publisher: '' });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [accentColor, setAccentColor] = useState<string>('#2b579a');
  const [viewState, setViewState] = useState<ViewState>(() => ViewEngine.getState());
  const [designState, setDesignState] = useState<DesignState>(() => DesignEngine.getState());
  const [reviewState, setReviewState] = useState<ReviewState>(() => ReviewEngine.getState());
  const [docVersion, setDocVersion] = useState(0);
  const lastTrackedTextRef = useRef<string>('');
  const wasTrackingRef = useRef<boolean>(false);
  const toastTimerRef = useRef<any>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 3200);
  }, []);
  // Dialog xác nhận lưu khi đóng
  const [showUnsavedDialog, setShowUnsavedDialog] = useState(false);
  const showUnsavedDialogRef = useRef(false);
  const pendingCloseRef = useRef<(() => void) | null>(null);
  const pendingIsExitRef = useRef(false);
  const discardChangesOnCloseRef = useRef(false);

  // ── Ribbon reactive state from RibbonController ────────────────────
  const rs = useRibbonState();
  const clipboardHistory = useClipboardHistory();

  // ── Install global keyboard shortcuts & AI Panel Manager ──────────
  useEffect(() => {
    // Register File Commands
    CommandDispatcher.registerRegistry(FileCommandRegistry.all());
    // Initialize File Engine
    FileEngine.initialize();

    // Register Insert Page Commands
    CommandDispatcher.registerRegistry(InsertPageCommandRegistry.all());
    InsertPageEngine.initialize();

    // Register Insert Table Commands
    CommandDispatcher.registerRegistry(InsertTableCommandRegistry.all());
    InsertTableEngine.initialize();

    // Register Insert Shape Commands
    CommandDispatcher.registerRegistry(InsertShapeCommandRegistry.all());
    InsertShapeEngine.initialize();

    // Register Insert Chart Commands
    CommandDispatcher.registerRegistry(InsertChartCommandRegistry.all());
    InsertChartEngine.initialize();

    // Register Insert SmartArt Commands
    CommandDispatcher.registerRegistry(InsertSmartArtCommandRegistry.all());
    InsertSmartArtEngine.initialize();

    // Register Insert Text Commands
    CommandDispatcher.registerRegistry(InsertTextCommandRegistry.all());
    InsertTextEngine.initialize();

    // Register Insert Header Footer Commands
    CommandDispatcher.registerRegistry(InsertHeaderFooterCommandRegistry.all());
    InsertHeaderFooterEngine.initialize();

    // Register Insert Reference Commands
    CommandDispatcher.registerRegistry(InsertReferenceCommandRegistry.all());
    InsertReferenceEngine.initialize();

    // Register Insert Equation Commands
    CommandDispatcher.registerRegistry(InsertEquationCommandRegistry.all());
    InsertEquationEngine.initialize();

    // Register Insert Symbol Commands
    CommandDispatcher.registerRegistry(InsertSymbolCommandRegistry.all());
    InsertSymbolEngine.initialize();

    // Register Insert Media Commands
    CommandDispatcher.registerRegistry(InsertMediaCommandRegistry.all());
    InsertMediaEngine.initialize();

    // Register Insert Object Commands
    CommandDispatcher.registerRegistry(InsertObjectCommandRegistry.all());
    InsertObjectEngine.initialize();

    // Register Insert Form Commands
    CommandDispatcher.registerRegistry(InsertFormCommandRegistry.all());
    InsertFormEngine.initialize();

    // Register Insert AI Commands
    CommandDispatcher.registerRegistry(InsertAICommandRegistry.all());
    InsertAIEngine.initialize();

    // Register Insert Plugin Commands
    CommandDispatcher.registerRegistry(InsertPluginCommandRegistry.all());
    InsertPluginEngine.initialize();

    // Register missing Insert Commands
    CommandDispatcher.registerRegistry(InsertIconCommandRegistry.all());
    CommandDispatcher.registerRegistry(InsertModel3DCommandRegistry.all());
    CommandDispatcher.registerRegistry(InsertCommentCommandRegistry.all());

    // Register Draw Commands
    CommandDispatcher.registerRegistry(DrawPensCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawHighlighterCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawEraserCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawLassoCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawInkToolsCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawInkToShapeCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawInkToTextCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawInkToMathCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawInkReplayCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawRulerCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawCanvasCommandRegistry.all());
    CommandDispatcher.registerRegistry(DrawAICommandRegistry.all());

    // Register Design Commands
    CommandDispatcher.registerRegistry(DesignThemesCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignColorsCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignFontsCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignSpacingCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignEffectsCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignStyleSetCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignPageBackgroundCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignWatermarkCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignPageColorCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignPageBordersCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignFormatCommandRegistry.all());
    CommandDispatcher.registerRegistry(DesignAICommandRegistry.all());

    // Register Layout Commands
    CommandDispatcher.registerRegistry(LayoutCommandRegistry.all());
    LayoutEngine.initialize();

    // Register Reference Commands
    CommandDispatcher.registerRegistry(ReferenceCommandRegistry.all());
    ReferenceEngine.initialize();

    // Register Review Commands
    CommandDispatcher.registerRegistry(ReviewCommandRegistry.all());
    ReviewEngine.initialize();

    // Register View Commands
    CommandDispatcher.registerRegistry(ViewCommandRegistry.all());
    ViewEngine.initialize();

    // Register Context Menu Commands
    CommandDispatcher.registerRegistry(ContextCommandRegistry.all());
    ContextEngine.initialize();

    // Register Internal Commands
    CommandDispatcher.registerRegistry(InternalCommandRegistry.all());
    InternalEngine.initialize();

    // Register AI Commands
    CommandDispatcher.registerRegistry(AICommandRegistry.all());
    AIEngine.initialize();

    // Register Insert Picture Commands
    CommandDispatcher.registerRegistry(InsertPictureCommandRegistry.all());
    InsertPictureEngine.initialize();

    RibbonController.refresh();

    const unsubFileSaved = FileEngine.on('file:saved', (file: any) => {
      setIsDirty(false);
      if (file?.path) {
        ReviewEngine.migrateDocumentKey(file.path);
        DrawStore.migrateDocKey(file.path);
      } else if (file?.cloudDocId) {
        const ck = `cloud:${file.cloudDocId}`;
        ReviewEngine.migrateDocumentKey(ck);
        DrawStore.migrateDocKey(ck);
      }
    });
    const unsubFileNew = FileEngine.on('file:new', (file: any) => {
      setIsDirty(false);
      lastTrackedTextRef.current = '';
      const freshKey = file?.documentId || `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      ReviewEngine.setDocumentKey(freshKey);
      ReviewEngine.resetChangesForCurrentDoc();
      DrawStore.setDocKey(freshKey);
      DrawStore.clear();
    });
    const unsubFileModified = FileEngine.on('file:modified', () => setIsDirty(true));
    const unsubFileOpened = FileEngine.on('file:opened', (ev: any) => {
      setIsDirty(false);
      lastTrackedTextRef.current = FileEngine.getFullDocumentText();
      const file = ev?.file || ev || FileEngine.getCurrentFile?.();
      const openKey = file?.path || (file?.cloudDocId ? `cloud:${file.cloudDocId}` : file?.documentId || file?.name || 'default');
      ReviewEngine.setDocumentKey(openKey);
      ReviewEngine.resetChangesForCurrentDoc();
      DrawStore.setDocKey(openKey);
    });

    AIProviderManager.initialize().then(() => {
      AIPanelManager.initialize();
    });
    
    const onStylePane = () => setShowStylePane(prev => !prev);
    const onFindPane = () => setShowFindPane(prev => !prev);
    const onParaDialog = () => setShowParaDialog(true);
    const onStyleInspector = () => setShowStyleInspector(prev => !prev);
    const onStyleManager = () => setShowStyleManager(true);
    const onGoTo = () => setShowGoToDialog(true);
    const onOpenSmartArt = () => setShowSmartArtGallery(true);
    const onOpenPrintMenu = () => {
      setFileMenuSection('print');
      setShowFileMenu(true);
    };

    document.addEventListener('officex:open-style-pane', onStylePane);
    document.addEventListener('officex:open-find-pane', onFindPane);
    document.addEventListener('officex:open-paragraph-dialog', onParaDialog);
    document.addEventListener('officex:open-style-inspector', onStyleInspector);
    document.addEventListener('officex:open-style-manager', onStyleManager);
    document.addEventListener('officex:open-goto', onGoTo);
    document.addEventListener('officex:open-smartart-gallery', onOpenSmartArt);
    document.addEventListener('officex:open-print-menu', onOpenPrintMenu);

    const uninstallShortcuts = ShortcutManager.install();

    // Auto-open file if passed via URL or double-click
    const urlParams = new URLSearchParams(window.location.search);
    const initialFile = urlParams.get('file');
    const initialTemplate = urlParams.get('template');
    if (initialFile) {
      setTimeout(() => {
        FileEngine.openFromPath(initialFile);
      }, 350);
    } else if (initialTemplate) {
      const docJson = buildWordTemplateDocJson(initialTemplate);
      if (docJson) {
        setTimeout(() => {
          const api = EditorAPI.getLegacy() as any;
          if (api && typeof api.setContent === 'function') {
            api.setContent(docJson);
          }
          document.getElementById('canvas-editor')?.focus();
        }, 400);
      }
    }

    const onAiAction = (e: Event) => {
      const action = (e as CustomEvent)?.detail?.action;
      if (action === 'rewrite') CommandDispatcher.dispatch('WORD.AI.REWRITE');
      else if (action === 'summarize') CommandDispatcher.dispatch('WORD.AI.SUMMARIZE');
      else if (action === 'translate') CommandDispatcher.dispatch('WORD.AI.TRANSLATE');
      else if (action === 'chat') CommandDispatcher.dispatch('WORD.AI.CHAT.OPEN');
    };
    const onToggleDictate = () => CommandDispatcher.dispatch('WORD.DICTATE.START');
    document.addEventListener('officex:ai-action', onAiAction);
    document.addEventListener('officex:toggle-dictate', onToggleDictate);

    return () => {
      uninstallShortcuts();
      unsubFileSaved();
      unsubFileNew();
      unsubFileModified();
      unsubFileOpened();
      FileEngine.dispose();
      AIPanelManager.dispose();
      document.removeEventListener('officex:open-style-pane', onStylePane);
      document.removeEventListener('officex:open-find-pane', onFindPane);
      document.removeEventListener('officex:open-paragraph-dialog', onParaDialog);
      document.removeEventListener('officex:open-style-inspector', onStyleInspector);
      document.removeEventListener('officex:open-style-manager', onStyleManager);
      document.removeEventListener('officex:open-goto', onGoTo);
      document.removeEventListener('officex:open-smartart-gallery', onOpenSmartArt);
      document.removeEventListener('officex:open-print-menu', onOpenPrintMenu);
      document.removeEventListener('officex:ai-action', onAiAction);
      document.removeEventListener('officex:toggle-dictate', onToggleDictate);
    };
  }, []);

  // Document dirty tracking
  useEffect(() => {
    if (activeDocumentId) {
      const emitter = documentManager.events(activeDocumentId);
      const handler = (e: { payload?: unknown }) => {
        setIsDirty(e.payload as boolean);
      };
      const maybeUnsub: unknown = emitter.on('document:dirty-changed', handler);
      return () => {
        if (typeof maybeUnsub === 'function') {
          (maybeUnsub as () => void)();
        } else if (typeof (emitter as any).off === 'function') {
          (emitter as any).off('document:dirty-changed', handler);
        }
      };
    }
  }, [activeDocumentId, documentManager]);

  useEffect(() => {
    const unsubPara = CommandDispatcher.subscribe('WORD.PARAGRAPH.DIALOG', () => {
      setShowParaDialog(true);
    });
    const unsubHomePara = CommandDispatcher.subscribe('WORD.HOME.PARAGRAPH.DIALOG', () => {
      setShowParaDialog(true);
    });
    const unsubHomeFont = CommandDispatcher.subscribe('WORD.HOME.FONT.DIALOG', () => {
      setShowParaDialog(true);
    });
    const unsubStylePane = CommandDispatcher.subscribe('WORD.STYLEPANE.TOGGLE', () => {
      setShowStylePane(prev => !prev);
    });
    const unsubInspector = CommandDispatcher.subscribe('WORD.STYLEINSPECTOR.TOGGLE', () => {
      setShowStyleInspector(prev => !prev);
    });
    const unsubManager = CommandDispatcher.subscribe('WORD.STYLEMANAGER.OPEN', () => {
      setShowStyleManager(true);
    });
    const unsubFind = CommandDispatcher.subscribe('WORD.FIND.OPEN', () => {
      setShowFindPane(prev => !prev);
    });
    const unsubGoTo = CommandDispatcher.subscribe('WORD.GOTO.OPEN', () => {
      setShowGoToDialog(true);
    });
    const unsubHeaderDialog = CommandDispatcher.subscribe('WORD.INSERT.HEADER.DIALOG', () => {
      setActiveTab('header_footer');
      setIsInHeaderFooter(true);
    });
    const unsubHeaderClose = CommandDispatcher.subscribe('WORD.HEADER_FOOTER.CLOSE', () => {
      setActiveTab('home');
      setIsInHeaderFooter(false);
    });
    const unsubEquation = CommandDispatcher.subscribe('WORD.INSERT.EQUATION', () => {
      setShowEquationPanel(prev => !prev);
    });
    return () => {
      unsubPara();
      unsubHomePara();
      unsubHomeFont();
      unsubStylePane();
      unsubInspector();
      unsubManager();
      unsubFind();
      unsubGoTo();
      unsubHeaderDialog();
      unsubHeaderClose();
      unsubEquation();
    };
  }, []);

  useEffect(() => {
    if (rs.editorState?.selectedSmartArtId) {
      setActiveTab('smartart_design');
    } else if (activeTab === 'smartart_design' || activeTab === 'smartart_format') {
      setActiveTab('home');
    }
  }, [rs.editorState?.selectedSmartArtId]);

  // When inside header/footer: switch to table_design when entering a table,
  // and back to header_footer when leaving
  useEffect(() => {
    if (isInHeaderFooter) {
      if (rs.isInTable && (activeTab === 'header_footer')) {
        setActiveTab('table_design');
      } else if (!rs.isInTable && (activeTab === 'table_design' || activeTab === 'table_layout')) {
        setActiveTab('header_footer');
      }
    }
  }, [rs.isInTable, isInHeaderFooter]);

  const handleSave = async () => {
    exec('WORD.FILE.SAVE');
  };

  // Xử lý đóng tài liệu (Ctrl+W / WORD.FILE.CLOSE) — hỏi lưu rồi reset về trang trắng, KHÔNG đóng cửa sổ
  const handleCloseDocument = useCallback(() => {
    if (showUnsavedDialogRef.current) return;
    const resetDoc = () => {
      FileEngine.closeWithoutSave();
      FileEngine.newDocument('blank');
      setIsDirty(false);
    };
    if (!FileEngine.needsSavePrompt()) {
      resetDoc();
      return;
    }
    showUnsavedDialogRef.current = true;
    pendingIsExitRef.current = false;
    pendingCloseRef.current = resetDoc;
    setShowUnsavedDialog(true);
  }, []);

  // Xử lý đóng cửa sổ / thoát ứng dụng (Alt+F4 / nút X / WORD.FILE.EXIT)
  const handleClose = useCallback(async () => {
    if (showUnsavedDialogRef.current) return;
    if (!FileEngine.needsSavePrompt()) {
      closeWindow();
      return;
    }
    showUnsavedDialogRef.current = true;
    pendingIsExitRef.current = true;
    pendingCloseRef.current = closeWindow;
    setShowUnsavedDialog(true);
  }, []);

  // Lắng nghe yêu cầu đóng cửa sổ từ Electron (khi bấm X trên thanh tiêu đề Windows hoặc Alt+F4)
  useEffect(() => {
    const electronAPI = (window as any).electronAPI;
    const ipc = (window as any).ipc;
    if (electronAPI?.onRequestClose) {
      return electronAPI.onRequestClose(() => {
        handleClose();
      });
    } else if (ipc?.on) {
      return ipc.on('window:request-close', () => {
        handleClose();
      });
    }
  }, [handleClose]);

  // beforeunload: bắt reload / đóng tab trình duyệt
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!discardChangesOnCloseRef.current && FileEngine.needsSavePrompt()) {
        e.preventDefault();
        e.returnValue = 'Tài liệu chưa được lưu. Bạn có muốn lưu không?';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const cacheStats = cacheManager.getStats();

  // All ribbon button clicks go through CommandDispatcher
  const exec = (cmdId: string, payload?: unknown) => {
    CommandDispatcher.dispatch(cmdId, payload);
  };

  const [docName, setDocName] = useState<string>(() => FileEngine.getCurrentFile()?.name || 'Document 1');
  const [docPath, setDocPath] = useState<string | null>(() => FileEngine.getCurrentFile()?.path || null);

  // Dialog chọn thư mục lưu
  const [showFolderDialog, setShowFolderDialog] = useState(false);
  const [folderDialogConfig, setFolderDialogConfig] = useState<{
    title?: string;
    subtitle?: string;
    initialFileName?: string;
    initialFolder?: string;
    resolve?: (path: string | null) => void;
  }>({});

  const promptFolderSave = useCallback((config?: {
    title?: string;
    subtitle?: string;
    initialFileName?: string;
    initialFolder?: string;
  }): Promise<string | null> => {
    return new Promise((resolve) => {
      const cur = FileEngine.getCurrentFile();
      const currentPath = cur?.path;
      let folderPart = '';
      if (currentPath && (currentPath.includes('\\') || currentPath.includes('/'))) {
        const sep = currentPath.includes('/') ? '/' : '\\';
        folderPart = currentPath.substring(0, currentPath.lastIndexOf(sep));
      }
      const namePart = cur?.name || 'Document 1.docx';

      setFolderDialogConfig({
        title: config?.title || 'Chọn Thư Mục Lưu Tài Liệu',
        subtitle: config?.subtitle || 'Vui lòng chọn thư mục và tên file để lưu trữ tài liệu:',
        initialFileName: config?.initialFileName || namePart,
        initialFolder: config?.initialFolder || folderPart,
        resolve,
      });
      setShowFolderDialog(true);
    });
  }, []);

  // Hook save dialog vào FileStorageEngine để khi gọi FileEngine.save() / saveAs() sẽ hiện hộp thoại thư mục
  useEffect(() => {
    FileStorageEngine.setSaveDialogHandler(async (defaultName) => {
      return promptFolderSave({ initialFileName: defaultName });
    });
    return () => {
      FileStorageEngine.setSaveDialogHandler(null);
    };
  }, [promptFolderSave]);

  // Hook commands đóng tài liệu & thoát ứng dụng (tránh double-invocation)
  useEffect(() => {
    FileEngine.setCloseHandler(handleCloseDocument);
    FileEngine.setExitHandler(handleClose);
    return () => {
      FileEngine.setCloseHandler(null);
      FileEngine.setExitHandler(null);
    };
  }, [handleClose, handleCloseDocument]);

  useEffect(() => {
    const updateInfo = (file: any) => {
      setDocName(file?.name || 'Document 1');
      setDocPath(file?.path || null);
    };
    const u1 = FileEngine.on('file:opened', updateInfo);
    const u2 = FileEngine.on('file:saved', updateInfo);
    const u3 = FileEngine.on('file:new', () => { setDocName('Document 1'); setDocPath(null); });
    const u4 = FileEngine.on('file:renamed', updateInfo);
    const u5 = FileEngine.on('file:error', (err: any) => {
      if (err) showToast(String(err));
    });
    return () => { u1(); u2(); u3(); u4(); u5(); };
  }, [showToast]);

  // ── Subscribe to ViewEngine, DesignEngine, ReviewEngine, ReferenceEngine ──
  useEffect(() => {
    const unsubView = ViewEngine.subscribe((vs) => {
      setViewState(vs);
      if (vs.darkMode !== 'light') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    });
    const unsubZoom = ViewEngine.on('ZoomChanged', (payload: any) => {
      const legacy = EditorAPI.getLegacy();
      if (!legacy) return;
      if (payload?.level === 'pagewidth') {
        const el = document.getElementById('canvas-editor');
        const w = el ? el.clientWidth : 1000;
        const pct = Math.max(50, Math.min(200, Math.round(((w - 80) / 816) * 100)));
        legacy.setZoom?.(pct);
      } else if (payload?.level === 'wholepage') {
        legacy.setZoom?.(68);
      } else if (payload?.level === 'multipage') {
        legacy.setZoom?.(52);
      } else if (typeof payload?.zoomLevel === 'number') {
        legacy.setZoom?.(payload.zoomLevel);
      }
    });
    const unsubDesign = DesignEngine.subscribe((ds) => {
      setDesignState(ds);
      const theme = DesignEngine.getActiveTheme();
      setAccentColor(theme.primary);
    });
    const unsubReview = ReviewEngine.subscribe((rsNext) => {
      setReviewState(rsNext);
      document.documentElement.dataset.spellcheck = String(rsNext.spellCheck);
      document.documentElement.lang = rsNext.language;
      if (rsNext.trackChanges && !wasTrackingRef.current) {
        lastTrackedTextRef.current = FileEngine.getFullDocumentText();
      }
      wasTrackingRef.current = rsNext.trackChanges;
    });
    const unsubTranslateReq = ReviewEngine.on('TranslateRequested', () => {
      AIPanelManager.openPanel('translate');
    });
    const unsubCompareReq = ReviewEngine.on('CompareRequested', () => {
      setShowCompareModal(true);
    });
    const unsubReviewToast = ReviewEngine.on('Toast', (e: any) => {
      if (e?.message) showToast(String(e.message));
    });
    const unsubDocReverted = ReviewEngine.on('DocumentReverted', (e: any) => {
      if (typeof e?.text === 'string') {
        lastTrackedTextRef.current = e.text;
      }
    });
    FileEngine.setDecryptPasswordPrompter(({ fileName, errorMessage, mode }) => {
      return new Promise<string | null>((resolve) => {
        setDecryptInput('');
        setDecryptPrompt({ fileName, errorMessage, mode, resolve });
      });
    });
    const unsubAiView = ViewEngine.on('AIViewOpened', () => {
      AIPanelManager.openPanel('chat');
    });
    const unsubImgModal = InsertPictureEngine.on('OnlineImageModalRequested', () => setShowOnlineImageModal(true));
    const unsubImgErr = InsertPictureEngine.on('ImageError', (e: any) => e?.message && showToast(e.message));
    const onImgModalEvt = () => setShowOnlineImageModal(true);
    window.addEventListener('officex:open-online-image-modal', onImgModalEvt);

    // References Engine real document insertions
    const insertRefText = (txt: string) => EditorAPI.getLegacy()?.insertTextAtSelection?.(txt);
    const unsubToc = ReferenceEngine.on('TOCInserted', () => {
      const headings = extractHeadings();
      if (headings.length === 0) {
        insertRefText('\nMỤC LỤC\n(Chưa tìm thấy tiêu đề — hãy định dạng Heading 1/2 trước khi tạo Mục lục)\n');
        showToast('Chưa có tiêu đề Heading trong tài liệu.');
        return;
      }
      const lines = headings.map((h, i) => {
        const indent = '  '.repeat(Math.max(0, h.level - 1));
        const approxPage = Math.max(1, Math.floor(h.paraIdx / 18) + 1);
        return `${indent}${i + 1}. ${h.text} ........ ${approxPage}`;
      });
      insertRefText(`\nMỤC LỤC\n${lines.join('\n')}\n\n`);
      showToast(`Đã tạo Mục lục (${headings.length} mục).`);
    });
    const unsubTocUpd = ReferenceEngine.on('TOCUpdated', () => {
      const headings = extractHeadings();
      const lines = headings.map((h, i) => `${'  '.repeat(Math.max(0, h.level - 1))}${i + 1}. ${h.text}`);
      showToast(`Mục lục có ${lines.length} tiêu đề.`);
      if (headings.length > 0) {
        insertRefText(`\nMỤC LỤC (CẬP NHẬT)\n${lines.join('\n')}\n\n`);
      }
    });
    const unsubFootnote = ReferenceEngine.on('FootnoteAction', (p: any) => {
      if (p?.action !== 'insert') return;
      const legacy = EditorAPI.getLegacy();
      const doc = legacy?.getDocModel?.();
      if (!legacy || !doc?.paras?.length) return;
      const note = ReferenceEngine.addNote('footnote', 'Nội dung chú thích chân trang...');
      const marker = `[${note.number}]`;
      const lastParaIdx = doc.paras.length - 1;
      const notePara = {
        id: `fn_${Date.now()}`,
        runs: [{ id: `fnr_${Date.now()}`, text: `${marker} Chú thích chân trang: ${note.text}`, fmt: { fontSize: 10, italic: true, color: '#475569' } }],
        fmt: { spaceBefore: 6 },
      };
      if (legacy.commitDocModel) {
        const res = insertDocText(doc, { paraIdx: lastParaIdx, charOffset: (doc.paras[lastParaIdx].runs || []).map((r: any) => r.text || '').join('').length }, marker);
        const merged = { ...res.doc, paras: [...res.doc.paras, notePara] };
        legacy.commitDocModel(merged, res.caret, null);
      } else {
        insertRefText(marker);
      }
      showToast(`Đã chèn Footnote ${marker}.`);
    });
    const unsubEndnote = ReferenceEngine.on('EndnoteAction', (p: any) => {
      if (p?.action !== 'insert') return;
      const legacy = EditorAPI.getLegacy();
      const doc = legacy?.getDocModel?.();
      if (!legacy || !doc?.paras?.length) return;
      const note = ReferenceEngine.addNote('endnote', 'Nội dung chú thích cuối bài...');
      const marker = `(i${note.number})`;
      const lastParaIdx = doc.paras.length - 1;
      const notePara = {
        id: `en_${Date.now()}`,
        runs: [{ id: `enr_${Date.now()}`, text: `${marker} Chú thích cuối bài: ${note.text}`, fmt: { fontSize: 10, italic: true, color: '#475569' } }],
        fmt: { spaceBefore: 6 },
      };
      if (legacy.commitDocModel) {
        const res = insertDocText(doc, { paraIdx: lastParaIdx, charOffset: (doc.paras[lastParaIdx].runs || []).map((r: any) => r.text || '').join('').length }, marker);
        const merged = { ...res.doc, paras: [...res.doc.paras, notePara] };
        legacy.commitDocModel(merged, res.caret, null);
      } else {
        insertRefText(marker);
      }
      showToast(`Đã chèn Endnote ${marker}.`);
    });
    const unsubCaption = ReferenceEngine.on('CaptionInserted', (p: any) => {
      const kind = p?.action === 'table' ? 'table' : p?.action === 'equation' ? 'equation' : 'figure';
      const label = ReferenceEngine.nextCaption(kind);
      insertRefText(`\n${label}: Mô tả nội dung\n`);
      showToast(`Đã chèn chú thích ${label}.`);
    });
    const unsubCitation = ReferenceEngine.on('CitationAction', (p: any) => {
      if (p?.action === 'manage') {
        setSourcesList(ReferenceEngine.getSources());
        setShowSourcesModal(true);
        return;
      }
      const sources = ReferenceEngine.getSources();
      const src = sources[0];
      if (!src) {
        setSourcesList([]);
        setShowSourcesModal(true);
        return;
      }
      const cite = ReferenceEngine.formatInlineCitation(src);
      insertRefText(` ${cite} `);
      showToast(`Đã chèn trích dẫn ${cite} (${ReferenceEngine.getStyle()}).`);
    });
    const unsubSources = ReferenceEngine.on('SourcesUpdated', (list: CitationSource[]) => {
      if (Array.isArray(list)) setSourcesList(list);
    });
    const unsubBib = ReferenceEngine.on('BibliographyUpdated', () => {
      const sources = ReferenceEngine.getSources();
      const style = ReferenceEngine.getStyle();
      const entries = sources.map((s, i) => ReferenceEngine.formatBibliographyEntry(s, i, style));
      insertRefText(`\nTÀI LIỆU THAM KHẢO (${style})\n${entries.join('\n')}\n`);
      showToast(`Đã chèn Danh mục tài liệu tham khảo (${style}).`);
    });
    const unsubCross = ReferenceEngine.on('CrossReferenceInserted', () => {
      const headings = extractHeadings();
      const target = headings[0]?.text || 'Mục 1';
      insertRefText(` (xem: "${target}") `);
    });
    const unsubFigTbl = ReferenceEngine.on('TableFiguresInserted', () => {
      insertRefText('\nDANH MỤC HÌNH ẢNH\nHình 1: Mô tả hình minh họa ........ 1\n');
    });
    const unsubBookmark = ReferenceEngine.on('BookmarkAction', (p: any) => {
      if (p?.action === 'insert') {
        const bm = `bookmark_${ReferenceEngine.getBookmarks().length + 1}`;
        ReferenceEngine.addBookmark(bm);
        insertRefText(` [🔖 ${bm}] `);
        showToast(`Đã thêm bookmark: ${bm}`);
      }
    });
    const unsubIndex = ReferenceEngine.on('IndexAction', (p: any) => {
      const selText = EditorAPI.getLegacy()?.getSelectedText?.()?.trim();
      if (p?.action === 'mark' && selText) {
        ReferenceEngine.addIndexEntry(selText);
        showToast(`Đã đánh dấu chỉ mục: ${selText}`);
      } else {
        const entries = ReferenceEngine.getIndexEntries();
        insertRefText(`\nCHỈ MỤC (INDEX)\n${entries.length ? entries.join('\n') : '(Chưa có mục đánh dấu)'}\n`);
      }
    });
    const unsubRefStyle = ReferenceEngine.on('AcademicStyleChanged', (p: any) => {
      if (p?.style) showToast(`Đã đổi chuẩn trích dẫn sang ${p.style}.`);
    });
    const unsubRefAi = ReferenceEngine.on('ReferenceValidated', () => {
      showToast(`Đã kiểm tra ${ReferenceEngine.getSources().length} nguồn trích dẫn hợp lệ.`);
    });

    // Shared Preferences subscription
    let prefsDisposed = false;
    let unsubPrefs: (() => void) | undefined;
    let prevPrefs: { theme?: string; accent?: string } | null = null;
    loadAndSubscribePreferences((prefs) => {
      if (prefsDisposed) return;
      const isInitial = prevPrefs === null;
      const themeChanged = isInitial || (prefs.theme !== undefined && prefs.theme !== prevPrefs?.theme);
      const accentChanged = isInitial || (prefs.accent !== undefined && prefs.accent !== prevPrefs?.accent);
      prevPrefs = {
        theme: prefs.theme ?? prevPrefs?.theme,
        accent: prefs.accent ?? prevPrefs?.accent,
      };
      applySharedPreferences(prefs, {
        onTheme: themeChanged ? (isDark) => ViewEngine.DarkMode(isDark ? 'dark' : 'light') : undefined,
        onAccent: accentChanged ? (color) => setAccentColor(color) : undefined,
        onAutoSave: (enabled, intervalMs) => {
          if (enabled) FileEngine.enableAutoSave();
          else FileEngine.disableAutoSave();
          if (intervalMs) FileEngine.setAutoSaveInterval(intervalMs);
        },
        onSpellCheck: (enabled) => ReviewEngine.setSpellCheck(enabled),
      });
    }, { isDisposed: () => prefsDisposed }).then((fn) => {
      if (prefsDisposed) fn();
      else unsubPrefs = fn;
    });

    // Track doc changes for NavigationPane, ReviewPanel, and Track Changes exact prefix/suffix diffing
    const unsubEditor = EditorAPI.subscribe((st) => {
      if (typeof st.zoom === 'number') {
        ViewEngine.SyncZoomFromEditor(st.zoom);
      }
      setDocVersion(v => v + 1);
      if (ReviewEngine.getState().trackChanges && !ReviewEngine.isTrackingSuppressed()) {
        const nowText = FileEngine.getFullDocumentText();
        const prevText = lastTrackedTextRef.current;
        if (nowText !== prevText) {
          let start = 0;
          const minLen = Math.min(prevText.length, nowText.length);
          while (start < minLen && prevText[start] === nowText[start]) start++;
          let prevEnd = prevText.length;
          let nowEnd = nowText.length;
          while (prevEnd > start && nowEnd > start && prevText[prevEnd - 1] === nowText[nowEnd - 1]) {
            prevEnd--;
            nowEnd--;
          }
          const deleted = prevText.slice(start, prevEnd);
          const inserted = nowText.slice(start, nowEnd);
          // Shift pending change offsets when an edit (including whitespace-only edits)
          // occurs strictly before existing tracked changes.
          ReviewEngine.shiftOffsetsForEdit(start, deleted.length, inserted.length);
          if (deleted.trim()) {
            ReviewEngine.recordChange('delete', deleted, 'Talos User', {
              beforeText: deleted,
              afterText: '',
              rangeStart: start,
              rangeEnd: start,
              contextBefore: prevText.slice(Math.max(0, start - 16), start),
              contextAfter: prevText.slice(prevEnd, prevEnd + 16),
            });
          }
          if (inserted.trim()) {
            ReviewEngine.recordChange('insert', inserted, 'Talos User', {
              beforeText: '',
              afterText: inserted,
              rangeStart: start,
              rangeEnd: nowEnd,
              contextBefore: nowText.slice(Math.max(0, start - 16), start),
              contextAfter: nowText.slice(nowEnd, nowEnd + 16),
            });
          }
          lastTrackedTextRef.current = nowText;
        }
      }
    });

    return () => {
      prefsDisposed = true;
      unsubView(); unsubZoom(); unsubDesign(); unsubReview();
      unsubTranslateReq(); unsubCompareReq(); unsubReviewToast(); unsubDocReverted(); unsubAiView();
      FileEngine.setDecryptPasswordPrompter(null);
      unsubImgModal(); unsubImgErr();
      window.removeEventListener('officex:open-online-image-modal', onImgModalEvt);
      unsubToc(); unsubTocUpd(); unsubFootnote(); unsubEndnote();
      unsubCaption(); unsubCitation(); unsubSources(); unsubBib(); unsubCross();
      unsubFigTbl(); unsubBookmark(); unsubIndex(); unsubRefStyle(); unsubRefAi();
      unsubPrefs?.();
      unsubEditor();
    };
  }, [showToast]);

  useEffect(() => {
    const onDrawWarn = (e: Event) => {
      const msg = (e as CustomEvent)?.detail?.message;
      if (msg) showToast(String(msg));
    };
    window.addEventListener('officex:draw-warning', onDrawWarn);
    return () => window.removeEventListener('officex:draw-warning', onDrawWarn);
  }, [showToast]);

  useEffect(() => {
    const cur = FileEngine.getCurrentFile();
    const initialKey = cur?.path || (cur?.cloudDocId ? `cloud:${cur.cloudDocId}` : cur?.documentId || 'default');
    ReviewEngine.setDocumentKey(initialKey);
    DrawStore.setDocKey(initialKey);
  }, []);

  useEffect(() => {
    if (activeTab !== 'draw' && DrawStore.getState().tool !== 'select') {
      DrawStore.setTool('select');
    }
  }, [activeTab]);

  return (
    <div className="flex flex-col h-screen bg-background text-foreground overflow-hidden font-sans">

      {/* ── Title Bar ─────────────────────────────────────────────── */}
      <div
        className="h-8 text-white flex items-center px-3 shrink-0 select-none no-print"
        style={{ WebkitAppRegion: 'drag', background: viewState.darkMode !== 'light' ? '#0f172a' : accentColor } as any}
      >
        <div className="flex items-center gap-2">
          <IconWord size={20} />
          <button
            onClick={() => exec('WORD.FILE.SAVE_AS')}
            className="flex items-center gap-2 hover:bg-white/20 px-2 py-0.5 rounded transition-colors text-left"
            title="Nhấn để đổi tên hoặc chọn thư mục lưu khác"
          >
            <span className="text-xs font-semibold">{isDirty ? '● ' : ''}{docName}</span>
            <span className="text-[10px] text-white/85 bg-white/20 px-1.5 py-0.5 rounded font-mono flex items-center gap-1">
              📁 {docPath ? (docPath.length > 32 ? '...' + docPath.slice(-28) : docPath) : 'Chưa chọn thư mục'}
            </span>
          </button>
          <span className="text-xs text-white/50">- Talos Word</span>
        </div>
        {/* Quick Access Toolbar */}
        <div className="flex items-center gap-1 ml-3" style={{ WebkitAppRegion: 'no-drag' } as any}>
          <span className="opacity-50">|</span>
          <span>Trang {rs.currentPage}/{rs.pageCount}</span>
          <span>Tiếng Việt</span>
          {isDirty && <span className="text-yellow-300 font-medium">● Unsaved</span>}
          <span className="text-green-300">✓ {rs.canUndo ? 'Đã sửa' : 'Đã lưu'}</span>
        </div>
        {/* Search Box */}
        <SearchBox />

        {/* Window controls */}
        <div className="ml-auto flex" style={{ WebkitAppRegion: 'no-drag' } as any}>
          <button className="w-10 h-8 flex items-center justify-center hover:bg-white/20 text-sm" onClick={minimizeWindow}>─</button>
          <button className="w-10 h-8 flex items-center justify-center hover:bg-white/20 text-sm" onClick={maximizeWindow}>□</button>
          <button className="w-10 h-8 flex items-center justify-center hover:bg-red-500 text-sm" onClick={handleClose}>✕</button>
        </div>
      </div>

      {/* ── Unsaved Changes Dialog ─────────────────────────────────── */}
      {showUnsavedDialog && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(0,0,0,0.55)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            background: '#fff', borderRadius: 10, padding: '28px 32px',
            minWidth: 380, boxShadow: '0 8px 40px rgba(0,0,0,0.25)',
            fontFamily: 'Calibri, Segoe UI, Arial, sans-serif',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <span style={{ fontSize: 28 }}>💾</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: '#1a1a2e' }}>Lưu thay đổi?</div>
                <div style={{ fontSize: 13, color: '#555', marginTop: 4 }}>
                  Tài liệu <b style={{ color: '#2b579a' }}>{docName}</b> có thay đổi chưa được lưu.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              <button
                onClick={() => {
                  showUnsavedDialogRef.current = false;
                  setShowUnsavedDialog(false);
                  pendingCloseRef.current = null;
                }}
                style={{
                  padding: '8px 18px', borderRadius: 6, border: '1px solid #ccc',
                  background: '#f5f5f5', cursor: 'pointer', fontSize: 13, fontWeight: 500,
                }}
              >Hủy</button>
              <button
                onClick={async () => {
                  if (pendingIsExitRef.current) {
                    discardChangesOnCloseRef.current = true;
                  }
                  showUnsavedDialogRef.current = false;
                  setShowUnsavedDialog(false);
                  const close = pendingCloseRef.current;
                  pendingCloseRef.current = null;
                  close?.();
                }}
                style={{
                  padding: '8px 18px', borderRadius: 6, border: '1px solid #e53e3e',
                  background: '#fff5f5', color: '#e53e3e', cursor: 'pointer', fontSize: 13, fontWeight: 500,
                }}
              >Không lưu</button>
              <button
                onClick={async () => {
                  showUnsavedDialogRef.current = false;
                  setShowUnsavedDialog(false);
                  const saved = await FileEngine.save();
                  if (saved) {
                    pendingCloseRef.current?.();
                  }
                  pendingCloseRef.current = null;
                }}
                style={{
                  padding: '8px 20px', borderRadius: 6, border: 'none',
                  background: '#2b579a', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600,
                }}
              >Lưu</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Folder Save Dialog ─────────────────────────────────────── */}
      <FolderSaveDialog
        isOpen={showFolderDialog}
        title={folderDialogConfig.title}
        subtitle={folderDialogConfig.subtitle}
        initialFileName={folderDialogConfig.initialFileName}
        initialFolder={folderDialogConfig.initialFolder}
        onSave={(fullPath, _fileName) => {
          setShowFolderDialog(false);
          folderDialogConfig.resolve?.(fullPath);
        }}
        onDismiss={() => {
          setShowFolderDialog(false);
          folderDialogConfig.resolve?.(null);
        }}
        onCancel={() => {
          setShowFolderDialog(false);
          folderDialogConfig.resolve?.(null);
        }}
      />

      {/* ── Modals ───────────────────────────────────────────────────────────────── */}
      {showParaDialog && <ParagraphDialog isOpen={showParaDialog} onClose={() => setShowParaDialog(false)} />}
      {showStyleManager && <StyleManagerDialog onClose={() => setShowStyleManager(false)} />}
      {showFileMenu && <FileMenu initialSection={fileMenuSection} onClose={() => { setShowFileMenu(false); setActiveTab('home'); setFileMenuSection('new'); }} />}
      <SmartArtGalleryModal 
        isOpen={showSmartArtGallery} 
        onClose={() => setShowSmartArtGallery(false)} 
        onInsert={(type, subType) => {
          EditorAPI.getLegacy()?.insertSmartArt?.(type, subType);
        }}
      />

      {/* ── Ribbon ─────────────────────────────────────────────────── */}
      <div className="bg-[#f3f3f3] dark:bg-card border-b border-border shrink-0 no-print">
        <Ribbon tabs={[
            ...ribbonTabs, 
            ...(rs.isInTable ? [
              { id: 'table_design', label: 'Thiết kế bảng', activeColor: '#2b579a' },
              { id: 'table_layout', label: 'Bố trí bảng', activeColor: '#2b579a' }
            ] : []),
            ...(rs.editorState?.selectedSmartArtId ? [
              { id: 'smartart_design', label: 'SmartArt Design', activeColor: '#1e3f70' },
              { id: 'smartart_format', label: 'Format', activeColor: '#1e3f70' }
            ] : []),
            ...(isInHeaderFooter ? [
              { id: 'header_footer', label: 'Đầu trang & Chân trang', activeColor: '#2b579a' }
            ] : [])
        ] as any} activeTab={activeTab} onChange={(tab) => {
          if (tab === 'file') { setShowFileMenu(true); return; }
          setActiveTab(tab);
        }} />
        <div className="px-2 pt-0.5 pb-0 flex flex-wrap items-start">

          {activeTab === 'file_tools' && (
            <FileRibbon />
          )}

          {activeTab === 'home' && <HomeRibbon />}

          {activeTab === 'ai' && <AIRibbon />}

          {activeTab === 'insert' && (
            <InsertRibbon />
          )}

          {activeTab === 'smartart_design' && (
            <SmartArtDesignRibbon />
          )}

          {activeTab === 'table_design' && <TableDesignRibbon />}

          {activeTab === 'table_layout' && <TableLayoutRibbon />}

          {activeTab === 'smartart_format' && (
            <SmartArtFormatRibbon />
          )}

          {activeTab === 'layout' && (
            <LayoutRibbon />
          )}

          {activeTab === 'references' && (
            <ReferencesRibbon />
          )}

          {activeTab === 'review' && (
            <ReviewRibbon />
          )}

          {activeTab === 'view' && (
            <ViewRibbon />
          )}

          {activeTab === 'draw' && (
            <DrawRibbon />
          )}

          {activeTab === 'design' && (
            <DesignRibbon />
          )}

          {activeTab === 'mailings' && (
            <MailingsRibbon />
          )}

          {activeTab === 'developer' && (
            <DeveloperRibbon />
          )}


          
          {(activeTab === 'header_footer' || (isInHeaderFooter && activeTab !== 'table_design' && activeTab !== 'table_layout')) && (
            <HeaderFooterRibbon />
          )}

          {activeTab === 'help' && <HelpRibbon />}

          {activeTab !== 'home' && activeTab !== 'ai' && activeTab !== 'file_tools' && activeTab !== 'insert' && activeTab !== 'layout' && activeTab !== 'references' && activeTab !== 'review' && activeTab !== 'view' && activeTab !== 'draw' && activeTab !== 'design' && activeTab !== 'mailings' && activeTab !== 'developer' && activeTab !== 'table_layout' && activeTab !== 'table_design' && activeTab !== 'help' && activeTab !== 'header_footer' && (
            <div className="flex items-center px-4 h-[78px] text-sm text-slate-400 italic">
              {activeTab.charAt(0).toUpperCase() + activeTab.slice(1)} tab — coming soon
            </div>
          )}
        </div>
      </div>



      {/* ── Dynamic View & Design Styles ───────────────────────────── */}
      <style>{`
        ${!viewState.showRuler ? '.ox-ruler-bar, .ox-ruler-col { display: none !important; }' : ''}
        ${viewState.showGridlines ? `
          .ox-page-box::after {
            content: "";
            position: absolute;
            inset: 0;
            pointer-events: none;
            z-index: 15;
            background-image:
              linear-gradient(to right, rgba(43,87,154,0.12) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(43,87,154,0.12) 1px, transparent 1px);
            background-size: 24px 24px;
          }
        ` : ''}
        ${viewState.mode === 'web' ? `
          #canvas-editor { background: #ffffff !important; padding: 0 !important; }
          .ox-page-box { box-shadow: none !important; margin-bottom: 0 !important; width: 100% !important; max-width: 1180px !important; }
        ` : ''}
        ${viewState.mode === 'read' ? `
          #canvas-editor { background: #f3efe6 !important; padding: 32px 0 !important; }
          .ox-page-box { background: #fffdf8 !important; box-shadow: 0 4px 24px rgba(0,0,0,0.08) !important; }
        ` : ''}
        ${viewState.mode === 'draft' ? `
          #canvas-editor { background: #f8fafc !important; padding: 8px 0 !important; }
          .ox-page-box { box-shadow: none !important; border: 1px dashed #cbd5e1 !important; margin-bottom: 6px !important; }
        ` : ''}
        ${viewState.darkMode === 'dark' ? `
          #canvas-editor { background: #0f172a !important; }
        ` : ''}
        ${viewState.darkMode === 'page' ? `
          #canvas-editor { background: #020617 !important; }
          .ox-page-box { filter: invert(0.9) hue-rotate(180deg); }
        ` : ''}
        ${designState.pageBorder.style !== 'none' ? (() => {
          const safeBorderColor = sanitizeHexColor(designState.pageBorder.color, '#2b579a');
          const safeBorderWidth = Math.max(1, Math.min(20, Math.round(Number(designState.pageBorder.width) || 2)));
          const safeBorderStyle =
            designState.pageBorder.style === 'dashed' ? 'dashed' :
            designState.pageBorder.style === 'double' ? 'double' :
            designState.pageBorder.style === 'dotted' ? 'dotted' :
            designState.pageBorder.style === '3d' ? 'ridge' : 'solid';
          return `
          .ox-page-box {
            outline: ${safeBorderWidth}px ${safeBorderStyle} ${safeBorderColor} !important;
            outline-offset: -14px !important;
            ${designState.pageBorder.style === 'shadow' ? 'box-shadow: 8px 8px 20px rgba(0,0,0,0.28) !important;' : ''}
            ${designState.pageBorder.style === 'art' ? `box-shadow: inset 0 0 0 6px ${safeBorderColor}, inset 0 0 0 10px #fff, inset 0 0 0 12px ${safeBorderColor} !important;` : ''}
          }`;
        })() : ''}
      `}</style>

      <div className="flex-1 bg-gray-100 dark:bg-slate-900 relative flex overflow-hidden">
        {/* Left Side: Clipboard Panel */}
        {rs.editorState.clipboardPanelOpen && (
          <div className="w-64 bg-white dark:bg-slate-800 border-r border-border flex flex-col shadow-sm z-10 shrink-0">
            <div className="h-8 border-b border-border flex items-center justify-between px-3 shrink-0">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 uppercase">Clipboard</span>
              <button 
                className="hover:text-red-500 text-slate-400"
                onClick={() => exec('WORD.HOME.CLIPBOARD.PANEL')}
              >×</button>
            </div>
            <div className="p-2 flex flex-col gap-1 border-b border-border shrink-0">
              <button 
                className="w-full h-6 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 rounded text-[11px] font-medium"
                onClick={() => ClipboardEngine.clearHistory()}
              >
                Clear All
              </button>
            </div>
            <div className="flex-1 overflow-auto p-2 flex flex-col gap-2">
              {clipboardHistory.length === 0 && (
                <div className="text-[11px] text-slate-400 text-center mt-4">Clipboard is empty.</div>
              )}
              {clipboardHistory.map(item => (
                <div 
                  key={item.id} 
                  className="p-2 border border-border rounded bg-white hover:border-blue-400 cursor-pointer shadow-sm group relative"
                  onClick={async () => {
                    await navigator.clipboard.write([
                      new ClipboardItem({
                        'text/plain': new Blob([item.textPreview], { type: 'text/plain' }),
                        'text/html': new Blob([`<div data-officex="${encodeURIComponent(JSON.stringify(item.paras))}">${item.textPreview}</div>`], { type: 'text/html' })
                      })
                    ]);
                    exec('WORD.HOME.PASTE');
                  }}
                  title="Click to paste"
                >
                  {/* Clipboard item content */}
                  <div className="text-[10px] text-slate-400 flex justify-between mb-1">
                    <span>{new Date(item.timestamp).toLocaleTimeString()}</span>
                  </div>
                  <div className="text-[11px] line-clamp-3 text-slate-700">
                    {item.textPreview}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Main Editor Canvas */}
        {/* ─── Document Area & Sidebars ────────────────────────────────────────────── */}
        <div className="flex flex-1 overflow-hidden relative bg-[#E6E6E6]">
          {viewState.showNavigation && (
            <NavigationPane docVersion={docVersion} onClose={() => ViewEngine.SetShow('navigation', false)} />
          )}
          {showFindPane && (
            <FindPane onClose={() => setShowFindPane(false)} />
          )}
          <div className="flex-1 relative flex flex-col overflow-hidden min-h-0">
            {reviewState.readOnly && (
              <div className="bg-amber-100 border-b border-amber-300 text-amber-900 text-xs px-4 py-1 flex items-center justify-between shrink-0 no-print">
                <span>🔒 Chế độ chỉ đọc (Protected View) — tài liệu đang được bảo vệ khỏi chỉnh sửa.</span>
                <button
                  onClick={() => ReviewEngine.setReadOnly(false)}
                  className="px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-semibold hover:bg-amber-700"
                >
                  Mở khóa chỉnh sửa
                </button>
              </div>
            )}
            <div className="flex-1 relative flex flex-col overflow-hidden min-h-0" style={reviewState.readOnly ? { pointerEvents: 'none', opacity: 0.96 } : undefined}>
              <ContextMenuProvider>
                <CanvasEditor />
              </ContextMenuProvider>
            </div>
            {viewState.splitWindow && (
              <div className="h-44 border-t-2 border-blue-500 bg-white dark:bg-slate-900 overflow-y-auto p-4 text-xs text-slate-800 dark:text-slate-100 shrink-0 no-print">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-blue-700 dark:text-blue-400">Split View (Xem tham chiếu)</span>
                  <button onClick={() => ViewEngine.Window('remove_split')} className="text-[10px] px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-100">Đóng Split</button>
                </div>
                <pre className="whitespace-pre-wrap font-sans leading-relaxed">{FileEngine.getFullDocumentText() || '(Tài liệu trống)'}</pre>
              </div>
            )}
          </div>
          {reviewState.panelOpen && (
            <ReviewPanel state={reviewState} docVersion={docVersion} />
          )}
          {showEquationPanel && <EquationPanel onClose={() => setShowEquationPanel(false)} />}
          <AIPanelHost />
        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[9998] bg-slate-900 text-white text-xs px-4 py-2 rounded-full shadow-lg no-print">
          {toastMsg}
        </div>
      )}

      {/* Online Image URL Modal */}
      <OnlineImageModal isOpen={showOnlineImageModal} onClose={() => setShowOnlineImageModal(false)} />

      {/* Compare 2 Documents Modal */}
      <CompareDocsModal isOpen={showCompareModal} onClose={() => setShowCompareModal(false)} />

      {/* Decrypt Password Prompt Modal (.oxdoc) */}
      {decryptPrompt && (
        <div className="fixed inset-0 z-[10001] bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-md p-5">
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 mb-1">
              {decryptPrompt.mode === 'encrypt' ? '🔒 Đặt mật khẩu mã hóa (.oxdoc)' : '🔒 Mở tệp được mã hóa'}
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              {decryptPrompt.mode === 'encrypt' ? (
                <>Đặt mật khẩu (tối thiểu 4 ký tự) để mã hóa tệp <b>{decryptPrompt.fileName}</b> bằng AES-GCM 256-bit:</>
              ) : (
                <>Tệp <b>{decryptPrompt.fileName}</b> được bảo vệ bằng mật khẩu (AES-GCM 256-bit). Nhập mật khẩu để giải mã:</>
              )}
            </p>
            {decryptPrompt.errorMessage && (
              <div className="mb-3 px-3 py-2 rounded border border-red-200 bg-red-50 text-red-700 text-xs">
                {decryptPrompt.errorMessage}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (decryptPrompt.mode === 'encrypt' && decryptInput.length < 4) {
                  setDecryptPrompt((prev) =>
                    prev ? { ...prev, errorMessage: 'Mật khẩu phải có ít nhất 4 ký tự.' } : prev
                  );
                  return;
                }
                const res = decryptPrompt.resolve;
                const val = decryptInput;
                setDecryptPrompt(null);
                setDecryptInput('');
                res(val);
              }}
            >
              <input
                autoFocus
                type="password"
                value={decryptInput}
                onChange={(e) => setDecryptInput(e.target.value)}
                placeholder={decryptPrompt.mode === 'encrypt' ? 'Nhập mật khẩu bảo vệ (≥ 4 ký tự)...' : 'Nhập mật khẩu...'}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500 mb-4"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const res = decryptPrompt.resolve;
                    setDecryptPrompt(null);
                    setDecryptInput('');
                    res(null);
                  }}
                  className="px-3 py-1.5 text-xs rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs rounded bg-blue-600 text-white font-semibold hover:bg-blue-700"
                >
                  {decryptPrompt.mode === 'encrypt' ? 'Mã hóa & Lưu' : 'Giải mã & Mở'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sources Manager Modal */}
      {showSourcesModal && (
        <div className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden font-sans text-xs text-slate-800">
            <div className="flex items-center justify-between px-4 py-3 bg-[#2b579a] text-white">
              <span className="font-semibold text-sm">Quản lý nguồn trích dẫn ({ReferenceEngine.getStyle()})</span>
              <button onClick={() => setShowSourcesModal(false)} className="hover:bg-white/20 rounded px-2 py-0.5 text-sm">✕</button>
            </div>
            <div className="p-4 flex flex-col gap-3 max-h-[65vh] overflow-y-auto">
              <div className="flex flex-col gap-2">
                {sourcesList.length === 0 ? (
                  <div className="text-slate-400 text-center py-4">Chưa có nguồn trích dẫn nào.</div>
                ) : (
                  sourcesList.map((src, idx) => (
                    <div key={src.id} className="p-2.5 rounded border border-slate-200 bg-slate-50 flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-slate-900">{src.title}</div>
                        <div className="text-[11px] text-slate-600">{src.author} ({src.year}){src.publisher ? ` — ${src.publisher}` : ''}</div>
                        <div className="text-[10px] text-blue-700 mt-1 font-mono">{ReferenceEngine.formatBibliographyEntry(src, idx, ReferenceEngine.getStyle())}</div>
                      </div>
                      <button
                        onClick={() => ReferenceEngine.deleteSource(src.id)}
                        className="text-red-600 hover:underline text-[11px] shrink-0"
                      >Xóa</button>
                    </div>
                  ))
                )}
              </div>
              <div className="border-t border-slate-200 pt-3 flex flex-col gap-2">
                <div className="font-semibold text-slate-700">Thêm nguồn mới</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={newSourceDraft.author}
                    onChange={(e) => setNewSourceDraft(d => ({ ...d, author: e.target.value }))}
                    placeholder="Tác giả (vd: Nguyen, V. A.)"
                    className="px-2 py-1.5 border border-slate-300 rounded outline-none focus:border-blue-500"
                  />
                  <input
                    value={newSourceDraft.year}
                    onChange={(e) => setNewSourceDraft(d => ({ ...d, year: e.target.value }))}
                    placeholder="Năm"
                    className="px-2 py-1.5 border border-slate-300 rounded outline-none focus:border-blue-500"
                  />
                </div>
                <input
                  value={newSourceDraft.title}
                  onChange={(e) => setNewSourceDraft(d => ({ ...d, title: e.target.value }))}
                  placeholder="Tên tài liệu / sách / bài báo"
                  className="px-2 py-1.5 border border-slate-300 rounded outline-none focus:border-blue-500"
                />
                <input
                  value={newSourceDraft.publisher}
                  onChange={(e) => setNewSourceDraft(d => ({ ...d, publisher: e.target.value }))}
                  placeholder="Nhà xuất bản (tùy chọn)"
                  className="px-2 py-1.5 border border-slate-300 rounded outline-none focus:border-blue-500"
                />
                <button
                  onClick={() => {
                    if (!newSourceDraft.author.trim() || !newSourceDraft.title.trim()) {
                      showToast('Vui lòng nhập Tác giả và Tên tài liệu.');
                      return;
                    }
                    ReferenceEngine.addSource({
                      author: newSourceDraft.author.trim(),
                      title: newSourceDraft.title.trim(),
                      year: newSourceDraft.year.trim() || String(new Date().getFullYear()),
                      publisher: newSourceDraft.publisher.trim() || undefined,
                      type: 'book',
                    });
                    setNewSourceDraft({ author: '', title: '', year: String(new Date().getFullYear()), publisher: '' });
                    showToast('Đã thêm nguồn trích dẫn.');
                  }}
                  className="self-end px-3 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700"
                >+ Thêm nguồn</button>
              </div>
            </div>
            <div className="flex justify-end px-4 py-2.5 border-t border-slate-200 bg-slate-50">
              <button onClick={() => setShowSourcesModal(false)} className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100">Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Status Bar ─────────────────────────────────────────────── */}
      {viewState.showStatusBar && (
        <div
          className="h-5 text-white flex items-center px-4 text-[10px] shrink-0 no-print"
          style={{ background: viewState.darkMode !== 'light' ? '#0f172a' : accentColor }}
        >
          <span className="opacity-90">
            Trang <strong style={{ fontWeight: 800, fontSize: 11, color: '#fff' }}>{rs.currentPage}</strong> / <strong style={{ fontWeight: 800, fontSize: 11, color: '#fff' }}>{rs.pageCount}</strong>
            &nbsp;&nbsp;|&nbsp;&nbsp;{rs.wordCount} từ
            &nbsp;&nbsp;|&nbsp;&nbsp;{viewState.mode.toUpperCase()}
            {reviewState.trackChanges && <span className="ml-2 px-1.5 py-0.2 bg-amber-400 text-slate-900 rounded font-semibold">TRACKING</span>}
            {reviewState.readOnly && <span className="ml-2 px-1.5 py-0.2 bg-red-400 text-white rounded font-semibold">READ-ONLY</span>}
          </span>

          <div className="ml-auto flex items-center gap-2">
            <button onClick={() => exec('WORD.VIEW.ZOOM.OUT')} className="hover:bg-white/20 px-1 rounded">-</button>
            <input 
              type="range" 
              min="25" max="400" step="5" 
              value={rs.editorState?.zoom ?? 100} 
              onChange={(e) => {
                const val = parseInt(e.target.value);
                EditorAPI.getLegacy()?.setZoom(val);
              }}
              className="w-24 h-1 bg-blue-300 rounded-lg appearance-none cursor-pointer"
            />
            <button onClick={() => exec('WORD.VIEW.ZOOM.IN')} className="hover:bg-white/20 px-1 rounded">+</button>
            <span className="w-8 text-right">{Math.round(rs.editorState?.zoom ?? 100)}%</span>
          </div>
        </div>
      )}
      
      <ParagraphDialog isOpen={showParaDialog} onClose={() => setShowParaDialog(false)} />
      {showStyleManager && <StyleManagerDialog onClose={() => setShowStyleManager(false)} />}
      {showGoToDialog && <GoToDialog onClose={() => setShowGoToDialog(false)} />}
    </div>
  );
}

const App = () => (
  <EngineProvider>
    <WordEditor />
  </EngineProvider>
);

export default App;
